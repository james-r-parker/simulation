// The world the kernel reference fixtures were recorded in: the defaults before a still body read fainter
// (stillness.md, E-ST-3). The fixtures pin each WASM kernel against the JS reference it replaced; the stillness factor
// runs in `writeRay`, outside every kernel, so the cases keep it off and the kernels stay checked digest for digest.
// `test/sim/golden.json` guards the default world, stillness on.
export const RECORDED_WORLD = Object.freeze({ stillFaint: 1 });
