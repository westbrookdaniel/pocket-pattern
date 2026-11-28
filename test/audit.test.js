import test from 'node:test';
import assert from 'node:assert/strict';
import { consoleDemo } from '../src/studio/factory.js';
import { session } from '../src/studio/session.js';
import { validSong, compileSong } from '../src/studio/project.js';
import { joinArea } from '../src/studio/area-join.js';
import { preparePunch } from '../src/studio/punch.js';
import { chasePose, makeObject } from '../src/studio/chase-model.js';
import { playerTemplate, applyJamTemplate } from '../src/studio/jam-templates.js';
import { rotatePlayers } from '../src/studio/jam-settings.js';

test('stale tabs merge song fields, and conflicting writes preserve two recoverable versions', () => {
  const data = new Map(),
    store = { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v) };
  const warnings = [],
    a = session(store, (s) => warnings.push(s)),
    b = session(store, (s) => warnings.push(s));
  a.change('tempo', (s) => (s.bpm = 137));
  b.change('rename', (s) => (s.name = 'Second tab'));
  const c = session(store, assert.fail);
  assert.equal(c.song.bpm, 137);
  assert.equal(c.song.name, 'Second tab');
  a.change('tempo', (s) => (s.bpm = 110));
  b.change('tempo', (s) => (s.bpm = 140));
  const latest = session(store, assert.fail);
  assert.ok(latest.songs.some((s) => s.bpm === 110));
  assert.ok(latest.songs.some((s) => s.bpm === 140));
  assert.equal(warnings.length, 1);
});
test('arrangement punch preserves cancel and changes only the selected occurrence at its local tempo', () => {
  const s = consoleDemo(),
    l = s.lanes[0],
    c = l.clips[1],
    r = s.riffs.find((r) => r.id === c.riff);
  s.master = [{ bar: c.bar, bpm: 86, transpose: 2 }];
  c.transpose = 3;
  const backup = structuredClone(s),
    plan = preparePunch(s, r, 1, 'Keys', 0, { lane: l.id, id: c.id });
  assert.equal(plan.bpm, 86);
  assert.equal(plan.songBar, c.bar + 1);
  assert.deepEqual(s, backup);
  assert.equal(plan.backing.lanes[0].clips[0].riff, l.clips[0].riff);
  assert.notEqual(plan.backing.lanes[0].clips[1].riff, c.riff);
  const id = plan.apply(s, [{ pitch: 67, step: 17, length: 2, velocity: 0.9 }]);
  assert.equal(l.clips[1].riff, id);
  assert.deepEqual(
    r,
    backup.riffs.find((x) => x.id === r.id),
  );
  assert.equal(
    s.riffs.at(-1).notes.find((n) => n.step === 17 && n.instrument === 'Keys').pitch,
    62,
  );
  assert.ok(validSong(s));
});
test('area join preserves timing and harmony across a multichannel selection', () => {
  const s = consoleDemo(),
    before = compileSong(s).lanes.flatMap((l) => l.events);
  joinArea(s, 0, 1, 0, 4);
  assert.ok(validSong(s));
  assert.equal(s.riffs.at(-1).bars, 4);
  assert.equal(s.riffs.at(-1).channels, 2);
  const props = (e) => [e.step, e.pitch, e.length, e.velocity];
  assert.deepEqual(
    compileSong(s)
      .lanes.flatMap((l) => l.events)
      .map(props),
    before.map(props),
  );
});
test('chase interpolation and reversal preserve object endpoints, templates rotate and reapply', () => {
  const o = makeObject('Orbit');
  o.frames.push({ ...o.frames[0], step: 15, x: 1 });
  const c = { bars: 1, direction: 'Forward', interpolation: 'Linear' };
  assert.equal(chasePose(c, o, 7.5).x, 0.5);
  c.direction = 'Reverse';
  assert.equal(chasePose(c, o, 0).x, 1);
  c.interpolation = 'Hold';
  assert.equal(chasePose(c, o, 5).x, 0);
  const s = consoleDemo(),
    t = playerTemplate(s, 0, 'Drum kit');
  s.jamTemplates = [t];
  rotatePlayers(s);
  assert.deepEqual(s.jam[1], t.pads);
  applyJamTemplate(s, t, 2);
  assert.deepEqual(s.jam[2], t.pads);
  assert.ok(validSong(s));
});
