import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFractalTreeGeometries,
  FRACTAL_SPECIES_ORDER,
  FRACTAL_TREE_PRESETS,
  FRACTAL_VARIANT_SEEDS,
  generateFractalTreeSkeleton,
} from './fractalTree';

test('fractal tree skeleton is deterministic for the same seed', () => {
  const a = generateFractalTreeSkeleton(104729, FRACTAL_TREE_PRESETS.oak);
  const b = generateFractalTreeSkeleton(104729, FRACTAL_TREE_PRESETS.oak);
  assert.equal(a.branches.length, b.branches.length);
  assert.equal(a.foliage.length, b.foliage.length);
  assert.equal(a.height, b.height);
  assert.deepEqual(a.branches[a.branches.length - 1], b.branches[b.branches.length - 1]);
  assert.deepEqual(a.foliage[0], b.foliage[0]);
});

test('branches taper monotonically in average radius and length across recursion depths', () => {
  const sk = generateFractalTreeSkeleton(224737, FRACTAL_TREE_PRESETS.elm);
  const byDepth = new Map<number, { lenSum: number; radSum: number; count: number }>();

  for (const seg of sk.branches) {
    if (seg.isRootFlare) continue;
    const len = Math.hypot(
      seg.end.x - seg.start.x,
      seg.end.y - seg.start.y,
      seg.end.z - seg.start.z
    );
    const entry = byDepth.get(seg.depth) ?? { lenSum: 0, radSum: 0, count: 0 };
    entry.lenSum += len;
    entry.radSum += seg.rTop;
    entry.count += 1;
    byDepth.set(seg.depth, entry);
  }

  for (let d = 1; d < FRACTAL_TREE_PRESETS.elm.maxDepth; d++) {
    const cur = byDepth.get(d);
    const next = byDepth.get(d + 1);
    assert.ok(cur && next, `missing branches at depth ${d} or ${d + 1}`);
    assert.ok(next.radSum / next.count < cur.radSum / cur.count, 'radius should taper with depth');
    assert.ok(next.lenSum / next.count < cur.lenSum / cur.count, 'length should shrink with depth');
  }
});

test('all 3 urban fractal species stay within realistic street-tree heights and ground flush', () => {
  for (let i = 0; i < FRACTAL_SPECIES_ORDER.length; i++) {
    const species = FRACTAL_SPECIES_ORDER[i];
    const sk = generateFractalTreeSkeleton(FRACTAL_VARIANT_SEEDS[i], FRACTAL_TREE_PRESETS[species]);
    assert.ok(sk.branches[0].start.y <= 0, `${species} root flare must anchor at/below y=0`);
    assert.ok(sk.height >= 4.5 && sk.height <= 9.5, `${species} height ${sk.height} out of bounds`);
    assert.ok(sk.crownRadius >= 1.2 && sk.crownRadius <= 5.5, `${species} crownRadius ${sk.crownRadius} out of bounds`);
    assert.ok(sk.foliage.length >= 25, `${species} should have rich outer leaf clusters`);
    assert.ok(sk.branches.length >= 30, `${species} should have visible recursive branching`);
  }
});

test('built BufferGeometries have valid positions, normals, vertex colors, and indices', () => {
  for (let v = 0; v < 3; v++) {
    const built = buildFractalTreeGeometries(v);
    for (const geo of [built.barkGeo, built.foliageGeo]) {
      const pos = geo.getAttribute('position');
      const nor = geo.getAttribute('normal');
      const col = geo.getAttribute('color');
      const idx = geo.getIndex();
      assert.ok(pos && nor && col && idx, `variant ${v} missing attribute`);
      assert.equal(pos.count, nor.count);
      assert.equal(pos.count, col.count);
      assert.ok(idx.count > 0 && idx.count % 3 === 0);
      assert.ok(geo.boundingSphere && Number.isFinite(geo.boundingSphere.radius));
      geo.dispose();
    }
  }
});
