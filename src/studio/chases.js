import { uid, shapes } from './project.js';
import { button, node } from './controls.js';
import { makeObject, directions, triggers, blend } from './chase-model.js';
export function chaseEditor(form, s, layer, bar, state, change, redraw) {
  if (layer >= 4 && layer !== 7) return;
  const box = node('fieldset'),
    title = node('legend', '', 'Chase editor');
  box.append(title);
  const cue = s.visuals.find((c) => c.bar === bar && (c.layer ?? 0) === layer);
  const chase = s.chases?.find((c) => c.id === cue?.chase);
  function select(label, choices, value, onchange) {
    const el = node('select'),
      l = node('label', '', label);
    for (const [name, id] of choices) el.add(new Option(name, id));
    el.ariaLabel = label;
    el.value = value;
    if (onchange) el.onchange = () => onchange(el.value);
    l.append(el);
    box.append(l);
    return el;
  }
  function field(label, value, min, max, step = 1) {
    const el = node('input'),
      l = node('label', '', label);
    el.type = min === undefined ? 'text' : 'number';
    if (min !== undefined) Object.assign(el, { min, max, step });
    else el.maxLength = 100;
    el.ariaLabel = label;
    el.value = value;
    l.append(el);
    box.append(l);
    return el;
  }
  function place(p, c) {
    p.bars = Math.max(p.bars, bar + c.bars);
    p.visuals = p.visuals.filter((v) => v.bar !== bar || (v.layer ?? 0) !== layer);
    p.visuals.push({
      bar,
      layer,
      chase: c.id,
      shape: c.objects[0].shape,
      color: c.objects[0].color,
      speed: 1,
    });
  }
  const lib = select(
    'Chase library',
    (s.chases ?? []).map((c) => [c.name, c.id]),
    chase?.id ?? s.chases?.[0]?.id,
  );
  box.append(
    button('Place chase', () =>
      change('place chase', (p) => {
        const c = p.chases?.find((c) => c.id === lib.value);
        if (!c) throw Error('Create a chase first.');
        place(p, c);
      }),
    ),
    button('New chase', () =>
      change('create chase', (p) => {
        const c = {
          id: uid(),
          name: 'Chase ' + ((p.chases?.length ?? 0) + 1),
          bars: 2,
          direction: 'Forward',
          interpolation: 'Linear',
          trigger: 'Timeline',
          channel: 0,
          threshold: 0,
          objects: [makeObject(cue?.shape ?? 'Orbit')],
        };
        (p.chases ??= []).push(c);
        place(p, c);
        state.object = 0;
      }),
    ),
  );
  form.append(box);
  if (!chase) return;
  const edit = (name, fn) => change(name, (p) => fn(p.chases.find((c) => c.id === chase.id)));
  box.append(
    button('Clone this chase', () =>
      change('clone chase', (p) => {
        const c = structuredClone(chase);
        c.id = uid();
        c.name = c.name.slice(0, 90) + ' copy';
        p.chases.push(c);
        place(p, c);
      }),
    ),
  );
  const name = field('Chase name', chase.name),
    bars = field('Length in bars', chase.bars, 1, 16);
  const choices = (a) => a.map((v) => [v, v]);
  const direction = select('Direction', choices(directions), chase.direction),
    interpolation = select('Transition', choices(blend), chase.interpolation);
  const trigger = select('Trigger', choices(triggers), chase.trigger),
    channel = field('Trigger channel', chase.channel + 1, 1, 24);
  const threshold = field('Minimum velocity', chase.threshold, 0, 1, 0.05);
  box.append(
    button('Apply chase settings', () =>
      edit('edit chase', (c) =>
        Object.assign(c, {
          name: name.value.trim(),
          bars: bars.valueAsNumber,
          direction: direction.value,
          interpolation: interpolation.value,
          trigger: trigger.value,
          channel: channel.valueAsNumber - 1,
          threshold: threshold.valueAsNumber,
        }),
      ),
    ),
  );
  const index = Math.min(state.object ?? 0, chase.objects.length - 1),
    object = chase.objects[index];
  select(
    'Object',
    chase.objects.map((o, i) => [i + 1 + ' · ' + o.shape, i]),
    index,
    (v) => {
      state.object = Number(v);
      state.frame = 0;
      redraw();
    },
  );
  const kind = select('Object shape', choices(shapes), object.shape),
    color = select(
      'Object color',
      ['Amber', 'Mint', 'Cyan', 'Violet', 'Coral', 'Lime'].map((v, i) => [v, i]),
      object.color,
    );
  box.append(
    button('Add object', () =>
      edit('add object', (c) => {
        state.object = c.objects.length;
        state.frame = 0;
        c.objects.push(makeObject(kind.value));
      }),
    ),
    button('Remove object', () =>
      edit('remove object', (c) => {
        if (c.objects.length === 1) throw Error('Keep one object in the chase.');
        c.objects.splice(index, 1);
        state.object = 0;
      }),
    ),
  );
  const f = object.frames.find((f) => f.step === state.frame) ?? object.frames[0];
  select(
    'Keyframes',
    object.frames.map((f) => ['Step ' + (f.step + 1), f.step]),
    f.step,
    (v) => {
      state.frame = Number(v);
      redraw();
    },
  );
  const at = field('Keyframe step', f.step + 1, 1, chase.bars * 16),
    x = field('Horizontal', f.x, -1, 1, 0.05),
    y = field('Vertical', f.y, -1, 1, 0.05),
    scale = field('Scale', f.scale, 0.05, 5, 0.05),
    rot = field('Rotation', f.rotation, -360, 360);
  const depth = field('Depth', f.z ?? 0, -0.9, 0.9, 0.05),
    tiltX = field('Tilt X', f.tiltX ?? 0, -180, 180),
    tiltY = field('Tilt Y', f.tiltY ?? 0, -180, 180);
  box.append(
    button('Set keyframe', () =>
      edit('set keyframe', (c) => {
        const o = c.objects[index],
          step = at.valueAsNumber - 1;
        o.shape = kind.value;
        o.color = Number(color.value);
        o.frames = o.frames.filter((f) => f.step !== step);
        o.frames.push({
          step,
          x: x.valueAsNumber,
          y: y.valueAsNumber,
          scale: scale.valueAsNumber,
          rotation: rot.valueAsNumber,
          z: depth.valueAsNumber,
          tiltX: tiltX.valueAsNumber,
          tiltY: tiltY.valueAsNumber,
        });
        o.frames.sort((a, b) => a.step - b.step);
        state.frame = step;
      }),
    ),
    button('Delete keyframe', () =>
      edit('delete keyframe', (c) => {
        if (c.objects[index].frames.length === 1) throw Error('Keep one keyframe per object.');
        c.objects[index].frames = c.objects[index].frames.filter((k) => k.step !== f.step);
      }),
    ),
  );
}
