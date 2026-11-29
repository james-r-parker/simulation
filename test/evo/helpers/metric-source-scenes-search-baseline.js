// Expected outputs of the search metrics (js/evo/scene-search.js) from the same sourceRun as the ecology baseline: no hunter
// and no forager stretch, so every reading is null with its reason.
const NO_BLIND = 'no alive hunter tick without prey in view after burn-in';
const NO_HUNTER_STRETCH = 'no alive hunter completed a 1000 tick stretch after burn-in';
const NO_FORAGER_STRETCH = 'no alive forager completed a 1000 tick stretch after burn-in';

export default {
    'eval.hunter_prey_view_share': { value: null, reason: 'no alive hunter after burn-in' },
    'eval.hunter_blind_stretch_p50': { value: null, reason: NO_BLIND },
    'eval.hunter_blind_stretch_p90': { value: null, reason: NO_BLIND },
    'eval.hunter_blind_long_share': { value: null, reason: 'no alive hunter after burn-in' },
    'eval.hunter_travel_per_1k': { value: null, reason: NO_HUNTER_STRETCH },
    'eval.hunter_range_per_1k': { value: null, reason: NO_HUNTER_STRETCH },
    'eval.forager_travel_per_1k': { value: null, reason: NO_FORAGER_STRETCH },
    'eval.forager_range_per_1k': { value: null, reason: NO_FORAGER_STRETCH },
};
