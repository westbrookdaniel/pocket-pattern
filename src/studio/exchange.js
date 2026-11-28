import { node, button } from './arranger.js';
import css from './exchange.css' with { type: 'text' };
import { emptySong, uid, validSong } from './project.js';
import { playerTemplate, templateRiffs, validateTemplates } from './jam-templates.js';
import { exportSamples, importPortableSamples } from '../samples/index.js';
import {
  portableBlob,
  portableJSON,
  referencedSampleIds,
  remapRiffSamples,
  validOwnedSamples,
  verifyAssets,
} from './project-file.js';

const groups = [
  ['riffs', 'Riffs'],
  ['chases', 'Chases'],
  ['jamTemplates', 'Jam templates'],
];
export function exchangeInventory(song) {
  return {
    riffs: song.riffs,
    chases: song.chases ?? [],
    jamTemplates: [
      ...(song.jamTemplates ?? []),
      ...Array.from({ length: 4 }, (_, bank) => playerTemplate(song, bank)),
    ],
  };
}

function chosen(contents, selection) {
  const selected = {};
  for (const [key] of groups) {
    const ids = new Set(selection[key]);
    selected[key] = contents[key].filter(({ id }) => ids.has(id));
    if (selected[key].length !== ids.size)
      throw Error('One of the selected components has gone missing.');
  }
  if (!groups.some(([key]) => selected[key].length)) throw Error('Choose at least one component.');
  const explicit = selected.riffs.map(({ id }) => id);
  const required = new Set([...explicit, ...selected.jamTemplates.flatMap(templateRiffs)]);
  selected.riffs = contents.riffs.filter(({ id }) => required.has(id));
  return { ...selected, explicit };
}

function validContents(contents) {
  return (
    Array.isArray(contents.riffs) &&
    Array.isArray(contents.chases) &&
    Array.isArray(contents.jamTemplates) &&
    validSong({ ...emptySong(), riffs: contents.riffs, chases: contents.chases }) &&
    validateTemplates(contents)
  );
}

function requireExactSamples(assets, required) {
  verifyAssets(assets, required);
  if (assets.length !== required.length)
    throw Error('The file has samples unrelated to these components.');
}

export async function componentFile(contents, selection) {
  const picked = chosen(contents, selection);
  if (!validContents(picked)) throw Error('These components contain invalid settings.');
  const samples = await exportSamples(referencedSampleIds(picked.riffs));
  return portableBlob({ format: 'pocket-components/1', ...picked, samples });
}

export async function readExchange(file) {
  const doc = await portableJSON(file);
  if (doc?.format === 'pocket-studio/1') {
    if (
      !validSong(doc.song) ||
      !validOwnedSamples(doc.song.sampleIds) ||
      !validateTemplates(doc.song)
    )
      throw Error('Unsupported or damaged Pocket Pattern project.');
    const contents = exchangeInventory(doc.song);
    verifyAssets(doc.samples, referencedSampleIds(contents.riffs));
    return { ...contents, explicit: contents.riffs.map(({ id }) => id), samples: doc.samples };
  }
  if (doc?.format !== 'pocket-components/1' || !validContents(doc))
    throw Error('Unsupported or damaged Pocket Pattern components.');
  const known = new Set(doc.riffs.map(({ id }) => id));
  if (
    !Array.isArray(doc.explicit) ||
    new Set(doc.explicit).size !== doc.explicit.length ||
    !doc.explicit.every((id) => known.has(id))
  )
    throw Error('The file has an invalid riff selection.');
  requireExactSamples(doc.samples, referencedSampleIds(doc.riffs));
  return doc;
}

function append(song, components, audioIds = [], { addOwnership = true } = {}) {
  song.riffs.push(...components.riffs);
  if (components.chases.length) (song.chases ??= []).push(...components.chases);
  if (components.jamTemplates.length) (song.jamTemplates ??= []).push(...components.jamTemplates);
  if (addOwnership && audioIds.length)
    song.sampleIds = [...new Set([...(song.sampleIds ?? []), ...audioIds])];
  if (!validSong(song) || !validateTemplates(song) || !validOwnedSamples(song.sampleIds))
    throw Error('These components exceed a limit in the current song.');
}

export async function prepareExchange(target, contents, selection) {
  const picked = chosen(contents, selection);
  if (!validContents(picked)) throw Error('These components contain invalid settings.');
  const required = referencedSampleIds(picked.riffs);
  const requiredSet = new Set(required);
  const assets = contents.samples.filter((asset) => requiredSet.has(asset?.id));
  requireExactSamples(assets, required);

  const insertedRiffs = new Map(picked.riffs.map(({ id }) => [id, uid()]));
  const remap = (id) => (id === null ? null : insertedRiffs.get(id));
  const components = {
    riffs: picked.riffs.map((riff) => ({ ...structuredClone(riff), id: remap(riff.id) })),
    chases: picked.chases.map((chase) => {
      const selectedChannel = selection.channels?.[chase.id];
      if (
        selectedChannel !== undefined &&
        (!Number.isInteger(selectedChannel) ||
          selectedChannel < 0 ||
          selectedChannel >= target.lanes.length)
      )
        throw Error('Choose a destination channel for the imported chase.');
      return {
        ...structuredClone(chase),
        id: uid(),
        channel: chase.trigger === 'Channel' ? (selectedChannel ?? chase.channel) : chase.channel,
      };
    }),
    jamTemplates: picked.jamTemplates.map((template) => ({
      id: uid(),
      name: template.name,
      pads: template.pads.map(remap),
      breaks: template.breaks.map(remap),
      melody: remap(template.melody),
      volume: template.volume,
      octave: template.octave,
    })),
  };
  const testSong = structuredClone(target);
  append(testSong, components, [], { addOwnership: false });
  const ids = await importPortableSamples(assets);
  remapRiffSamples(components.riffs, ids);
  return {
    counts: Object.fromEntries(groups.map(([key]) => [key, components[key].length])),
    apply(song) {
      if (song.id !== target.id)
        throw Error('The active song changed. Choose the destination again.');
      append(song, structuredClone(components), [...ids.values()]);
    },
  };
}

export function mountExchange(host, { song, change, download, report, onImport = () => {} }) {
  const dialog = node('dialog', 'component-exchange');
  dialog.ariaLabel = 'Exchange song components';
  const headline = node('h2', '', 'Exchange song components');
  const status = node('p', 'hint');
  status.setAttribute('role', 'status');
  const choices = node('div', 'component-choices');
  const actions = node('div', 'group');
  const file = node('input');
  file.type = 'file';
  file.accept = '.pocket,.pocket-components,.json,application/json';
  file.ariaLabel = 'Choose component or project file';
  const choose = button('Choose source file', () => file.click());
  const close = button('Close', () => dialog.close());
  const exportMode = button('Use current song', () => showOptions(exchangeInventory(song())));
  let current;
  let importing = false;
  let selected = {};
  let channelInputs = new Map();
  let busy = false;
  function setBusy(next) {
    busy = next;
    close.disabled = choose.disabled = exportMode.disabled = next;
    updateAction();
  }
  dialog.addEventListener('cancel', (event) => {
    if (busy) event.preventDefault();
  });
  const apply = button('Export selected', async () => {
    setBusy(true);
    status.textContent = '';
    try {
      const selection = Object.fromEntries(
        groups.map(([key]) => [
          key,
          Array.from(selected[key].entries())
            .filter(([, input]) => input.checked)
            .map(([id]) => id),
        ]),
      );
      selection.channels = Object.fromEntries(
        [...channelInputs].map(([id, input]) => [id, Number(input.value)]),
      );
      if (importing) {
        const prepared = await prepareExchange(song(), current, selection);
        if (!change('import song components', prepared.apply))
          throw Error('The target song changed. Try the import again.');
        await onImport();
        report('Imported selected components into the current song.');
      } else {
        download(await componentFile(current, selection), song().name + '.pocket-components');
        report('Exported selected components.');
      }
      dialog.close();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      setBusy(false);
    }
  });
  file.setAttribute('hidden', '');
  file.onchange = async () => {
    const incoming = file.files[0];
    file.value = '';
    if (!incoming) return;
    setBusy(true);
    try {
      showOptions(await readExchange(incoming), true);
      status.textContent = 'Choose the components to add to the current song.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      setBusy(false);
    }
  };
  actions.append(choose, exportMode, close);
  dialog.append(node('style', '', css), headline, actions, file, choices, apply, status);
  host.append(dialog);

  function updateAction() {
    apply.disabled =
      busy ||
      !Object.values(selected).some((items) => [...items.values()].some((input) => input.checked));
  }

  function showOptions(contents, fromFile = false) {
    current = contents;
    importing = fromFile;
    selected = {};
    channelInputs = new Map();
    status.textContent = '';
    choices.replaceChildren();
    exportMode.hidden = !importing;
    apply.textContent = importing ? 'Import selected' : 'Export selected';
    for (const [key, caption] of groups) {
      selected[key] = new Map();
      if (!contents[key].length) continue;
      const fieldset = node('fieldset');
      fieldset.append(node('legend', '', caption));
      for (const item of contents[key]) {
        const input = node('input');
        input.type = 'checkbox';
        input.onchange = updateAction;
        const row = node('div', 'component-choice');
        const label = node('label');
        label.append(input, document.createTextNode(item.name));
        row.append(label);
        if (fromFile && key === 'chases' && item.trigger === 'Channel') {
          const channel = node('select');
          channel.ariaLabel = 'Trigger channel for ' + item.name;
          for (const [index, lane] of song().lanes.entries())
            channel.add(new Option(lane.name, index));
          channel.value = item.channel < channel.options.length ? item.channel : 0;
          channelInputs.set(item.id, channel);
          row.append(channel);
        }
        fieldset.append(row);
        selected[key].set(item.id, input);
      }
      choices.append(fieldset);
    }
    updateAction();
  }

  return {
    show() {
      showOptions(exchangeInventory(song()));
      dialog.showModal();
    },
  };
}
