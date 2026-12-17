import test from "node:test";
import assert from "node:assert/strict";
import { shotZones, shotZoneAt, aggregateShotZones, zoneColor } from "../src/utils/shotZones.js";

test("all twelve zone label anchors classify in their own region", () => {
  assert.equal(shotZones.length, 12);
  for (const zone of shotZones) assert.equal(shotZoneAt(...zone.anchor), zone.id, zone.label);
});

test("court boundaries, rim and paint have deterministic ownership", () => {
  assert.equal(shotZoneAt(7.5, 2.825), "rim");
  assert.equal(shotZoneAt(6.25, 0), "rim", "restricted area extends to the baseline");
  assert.equal(shotZoneAt(6.24, 0), "paint");
  assert.equal(shotZoneAt(7.5, 2.826), "paint");
  assert.equal(shotZoneAt(5.05, 5.8), "paint");
  assert.equal(shotZoneAt(0.9, 2), "mid-0");
  assert.equal(shotZoneAt(14.1, 2), "mid-4");
  assert.equal(shotZoneAt(0, 2.99), "corner-left");
  assert.equal(shotZoneAt(0, 2.991), "three-0");
  assert.equal(shotZoneAt(15, 14), "three-2");
  assert.equal(shotZoneAt(7.5, 14), "three-1");
  for (const [x,y] of [[-1,0],[16,0],[1,-1],[1,15],[NaN,1],[1,Infinity]]) assert.equal(shotZoneAt(x,y), null);
  for (let x = 0; x <= 15; x += 0.25) for (let y = 0; y <= 14; y += 0.25) {
    assert.ok(shotZones.some(zone => zone.id === shotZoneAt(x,y)), `${x},${y}`);
  }
});

test("aggregation uses location, supports opponents, and ignores invalid and deleted records", () => {
  const shots = [
    { type: "THREE_MADE", shot_x: "7.5", shot_y: "1.575" },
    { type: "OPP_TWO_MISS", shot_x: 7.5, shot_y: 1.575 },
    { type: "TWO_MADE", shot_x: 0, shot_y: 0 },
    { type: "FT_MADE", shot_x: 7.5, shot_y: 1 },
    { type: "TWO_MADE", shot_x: null, shot_y: 1 },
    { type: "TWO_MADE", shot_x: 20, shot_y: 1 },
    { type: "TWO_MADE", shot_x: 7.5, shot_y: 1, is_deleted: true },
  ];
  const totals = aggregateShotZones(shots);
  assert.equal(totals.reduce((sum, zone) => sum + zone.attempts, 0), 3);
  assert.equal(totals.reduce((sum, zone) => sum + zone.makes, 0), 2);
  assert.equal(totals[0].makes, 1);
  assert.equal(totals[0].attempts, 2);
  assert.ok(aggregateShotZones().every(zone => zone.attempts === 0));
  assert.notEqual(zoneColor(0, 0), zoneColor(0, 1));
});
