// Expected outputs of the search metrics (js/evo/scene-search.js) from the same sourceRun as the ecology baseline: no hunter
// and no forager stretch, so every reading is null with its reason.
const NO_BLIND = 'no alive hunter tick without prey in view after burn-in';
const NO_FIND = 'no hunter blind stretch of 100 ticks or more ended after burn-in';
const NO_HUNTER_STRETCH = 'no alive hunter completed a 1000 tick stretch after burn-in';
const NO_FORAGER_STRETCH = 'no alive forager completed a 1000 tick stretch after burn-in';

export default {
    'eval.hunter_prey_view_share': { value: null, reason: 'no alive hunter after burn-in' },
    'eval.hunter_blind_stretch_p50': { value: null, reason: NO_BLIND },
    'eval.hunter_blind_stretch_p90': { value: null, reason: NO_BLIND },
    'eval.hunter_blind_long_share': { value: null, reason: 'no alive hunter after burn-in' },
    'eval.hunter_find_by_moving_share': {
        value: null,
        reason: 'no such ending had a sighted prey with enough history',
    },
    'eval.hunter_find_patch_distance': { value: null, reason: NO_FIND },
    'eval.hunter_patch_distance': { value: null, reason: 'no living food patch at a sampled tick' },
    'eval.hunter_find_prey_in_patch_share': { value: null, reason: NO_FIND },
    'eval.hunter_find_by_moving_share.forager': {
        value: null,
        reason: 'no such ending had a sighted forager with enough history',
    },
    'eval.hunter_find_by_moving_share.reproducer': {
        value: null,
        reason: 'no such ending had a sighted reproducer with enough history',
    },
    'eval.hunter_find_by_moving_share.scout': {
        value: null,
        reason: 'no such ending had a sighted scout with enough history',
    },
    'eval.hunter_find_by_moving_share.defender': {
        value: null,
        reason: 'no such ending had a sighted defender with enough history',
    },
    'eval.hunter_find_prey_sprint_share': { value: null, reason: 'no such ending had a sighted prey' },
    'eval.hunter_travel_per_1k': { value: null, reason: NO_HUNTER_STRETCH },
    'eval.hunter_range_per_1k': { value: null, reason: NO_HUNTER_STRETCH },
    'eval.forager_travel_per_1k': { value: null, reason: NO_FORAGER_STRETCH },
    'eval.forager_range_per_1k': { value: null, reason: NO_FORAGER_STRETCH },
};
