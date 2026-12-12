// The text form of the evidence companion (`compare-evidence.mjs`), appended to `eval:compare` output.

const SHARE_DIFFERENCES = ['share difference', 'share change'];

/** @returns {string} 4 significant digits, percentage points for a difference of shares, `-` for no value */
function shown(/** @type {number | null} */ value, /** @type {string} */ unit) {
    if (value === null) {
        return '-';
    }
    const scaled = SHARE_DIFFERENCES.includes(unit) ? value * 100 : value;
    const text = String(Number(scaled.toPrecision(4)));
    return SHARE_DIFFERENCES.includes(unit) ? `${text} pp` : text;
}

/** @returns {string} an arm's estimate with its seed signs (a signed contrast), seeds read and pooled sums */
function armText(/** @type {Record<string, any>} */ record, /** @type {'before' | 'after'} */ arm) {
    const exposure = record.exposure[arm];
    if (exposure === null) {
        return 'missing';
    }
    const signs = record.signs?.[arm];
    const { pooled } = exposure;
    const parts = [
        ...(signs ? [`${signs.negative} negative, ${signs.zero} zero, ${signs.positive} positive`] : []),
        `${exposure.read}/${exposure.attempted} seeds`,
        ...(pooled ? [`${Math.round(pooled.num)} / ${Math.round(pooled.den)} over ${pooled.seeds}`] : []),
    ];
    return `${shown(record.estimate[arm], record.unit)} (${parts.join('; ')})`;
}

/** @returns {string[]} a record's line, its required readings and its warnings */
function recordLines(/** @type {Record<string, any>} */ record) {
    const name = `${record.metric} [${record.scene ?? 'World'}, ${record.type}]`;
    const checks = record.companions.map((/** @type {Record<string, any>} */ c) =>
        c.metric === null
            ? `    ${c.label}: unavailable (${c.unavailable})`
            : `    ${c.label}: ${shown(c.before, '')} -> ${shown(c.after, '')}`,
    );
    return [
        `${name} before ${armText(record, 'before')}, after ${armText(record, 'after')}: ${record.verdict}`,
        `    ${record.label}`,
        ...checks,
        ...(record.warnings.length > 0 ? [`    ! ${record.warnings.join('; ')}`] : []),
    ];
}

/** @returns {string} an arm's provenance */
function armLine(/** @type {string} */ arm, /** @type {Record<string, any>} */ of) {
    const floor = of.floorTrigger === null ? 'unknown' : of.floorTrigger;
    return `${arm}: rulesHash ${of.rulesHash}, ${of.ticks} ticks, floor trigger ${floor}, ${of.seeds.length} seeds, sha ${of.sha}`;
}

/**
 * @param {ReturnType<typeof import('./compare-evidence.mjs').buildEvidence>} evidence the companion export
 * @returns {string[]} the section's lines; a record whose metric neither report holds is only counted
 */
export function formatEvidence({ schema, arms, pairing, warnings, records }) {
    const held = records.filter((r) => r.exposure.before !== null || r.exposure.after !== null);
    const missing = records.length - held.length;
    const ids = (/** @type {string} */ name, /** @type {number[]} */ list) =>
        list.length > 0 ? [`only in ${name}: ${list.join(', ')}`] : [];
    return [
        `Evidence (schema ${schema})`,
        armLine('before', arms.before),
        armLine('after', arms.after),
        `paired seeds: ${pairing.paired}`,
        ...ids('before', pairing.onlyBefore),
        ...ids('after', pairing.onlyAfter),
        ...warnings.map((w) => `! ${w}`),
        ...held.flatMap(recordLines),
        ...(missing > 0 ? [`${missing} bound headlines are in neither report`] : []),
    ];
}
