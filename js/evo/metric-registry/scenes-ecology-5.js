// Registry entries of the scenes-ecology family (part 5): the R5 split of the find endings (senses-and-motor.md); see
// index.js and docs/designs/metric-trust.md.

import { entry } from './entry.js';

export const SCENES_ECOLOGY_5 = {
    'eval.hunter_find_by_moving_share.forager': entry('scenes-ecology', {
        module: 'js/evo/scene-search-find.js',
        meaning:
            'eval.hunter_find_by_moving_share for the endings whose sighted prey is a forager: high means hunters walk up to foragers, low means foragers walk into view.',
        counts: 'Of the hunter blind stretches of 100 ticks or more that ended after burn-in with a sighted forager (the body on the nearest prey ray) holding 50 ticks of history, the share where the hunter moved farther over the last 50 ticks than that forager.',
        unit: 'share',
        direction: 'watch',
        intended: 'higher',
        nullWhen: ['no such ending had a sighted forager with enough history'],
        expectedFlat: 'not yet measured: the live reading is recorded in E295',
        arithmetic: 'test/evo/scene-search-find.test.js',
    }),
    'eval.hunter_find_by_moving_share.reproducer': entry('scenes-ecology', {
        module: 'js/evo/scene-search-find.js',
        meaning:
            'eval.hunter_find_by_moving_share for the endings whose sighted prey is a reproducer: high means hunters walk up to reproducers, low means reproducers walk into view.',
        counts: 'Of the hunter blind stretches of 100 ticks or more that ended after burn-in with a sighted reproducer (the body on the nearest prey ray) holding 50 ticks of history, the share where the hunter moved farther over the last 50 ticks than that reproducer.',
        unit: 'share',
        direction: 'watch',
        intended: 'higher',
        nullWhen: ['no such ending had a sighted reproducer with enough history'],
        expectedFlat: 'not yet measured: the live reading is recorded in E295',
        arithmetic: 'test/evo/scene-search-find.test.js',
    }),
    'eval.hunter_find_by_moving_share.scout': entry('scenes-ecology', {
        module: 'js/evo/scene-search-find.js',
        meaning:
            'eval.hunter_find_by_moving_share for the endings whose sighted prey is a scout: high means hunters walk up to scouts, low means scouts walk into view.',
        counts: 'Of the hunter blind stretches of 100 ticks or more that ended after burn-in with a sighted scout (the body on the nearest prey ray) holding 50 ticks of history, the share where the hunter moved farther over the last 50 ticks than that scout.',
        unit: 'share',
        direction: 'watch',
        intended: 'higher',
        nullWhen: ['no such ending had a sighted scout with enough history'],
        expectedFlat: 'not yet measured: the live reading is recorded in E295',
        arithmetic: 'test/evo/scene-search-find.test.js',
    }),
    'eval.hunter_find_by_moving_share.defender': entry('scenes-ecology', {
        module: 'js/evo/scene-search-find.js',
        meaning:
            'eval.hunter_find_by_moving_share for the endings whose sighted prey is a defender: high means hunters walk up to defenders, low means defenders walk into view.',
        counts: 'Of the hunter blind stretches of 100 ticks or more that ended after burn-in with a sighted defender (the body on the nearest prey ray) holding 50 ticks of history, the share where the hunter moved farther over the last 50 ticks than that defender.',
        unit: 'share',
        direction: 'watch',
        intended: 'higher',
        nullWhen: ['no such ending had a sighted defender with enough history'],
        expectedFlat: 'not yet measured: the live reading is recorded in E295',
        arithmetic: 'test/evo/scene-search-find.test.js',
    }),
    'eval.hunter_find_prey_sprint_share': entry('scenes-ecology', {
        module: 'js/evo/scene-search-find.js',
        meaning:
            'How often the prey a hunter finds after a long blind stretch is sprinting: high means prey arrives fast (often fleeing another threat), low means the hunter closes on prey moving at its own pace.',
        counts: "Of the endings of a hunter blind stretch of 100 ticks or more after burn-in with a sighted prey (the body on the nearest prey ray), the share where that prey's SPRINT output is above 0 on the ending tick.",
        unit: 'share',
        direction: 'watch',
        intended: 'lower',
        nullWhen: ['no such ending had a sighted prey'],
        expectedFlat: 'not yet measured: the live reading is recorded in E295',
        arithmetic: 'test/evo/scene-search-find.test.js',
    }),
};
