import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
export const root = fileURLToPath(new URL('../', import.meta.url));
export async function buildApp() {
  const bundle = await build({
    absWorkingDir: root,
    entryPoints: ['src/main.js'],
    bundle: true,
    format: 'iife',
    target: ['safari17', 'chrome120'],
    write: false,
    minify: true,
    legalComments: 'inline',
    loader: { '.wav': 'dataurl' },
  });
  const [
    html,
    css,
    license,
    studio,
    samples,
    consoleStyle,
    songStyle,
    deckStyle,
    displayStyle,
    jamStyle,
    fontLicense,
  ] = await Promise.all(
    [
      'src/index.html',
      'src/ui/style.css',
      'node_modules/@ui-sdk/web/LICENSE',
      'src/studio/style.css',
      'src/samples/style.css',
      'src/console/style.css',
      'src/console/song.css',
      'src/console/decks.css',
      'src/console/display.css',
      'src/console/jam.css',
      'src/console/fonts/OFL.txt',
    ].map((f) => readFile(root + f, 'utf8')),
  );
  const font = (await readFile(root + 'src/console/fonts/pixelify.ttf')).toString('base64');
  const readout = (await readFile(root + 'src/console/fonts/readout.ttf')).toString('base64');
  const attribution =
    fontLicense +
    '\n' +
    'Vercel UI SDK · Apache 2.0\n' +
    license +
    '\nAVP by Alejandro Delgado, CC BY 4.0. https://doi.org/10.5281/zenodo.3250230 · https://creativecommons.org/licenses/by/4.0/ · Vocal samples trimmed, normalized and sequenced. Model fitted on derived features.';
  const page = html
    .replace('/* STYLES */', () =>
      [
        css,
        studio,
        samples,
        consoleStyle,
        songStyle,
        deckStyle,
        displayStyle.replace('PIXEL_FONT_DATA', font).replace('READOUT_FONT_DATA', readout),
        jamStyle,
      ].join('\n'),
    )
    .replace(
      '/* BUNDLE */',
      () =>
        '/* ' +
        attribution +
        ' */\n' +
        bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'),
    );
  await mkdir(root + 'dist', { recursive: true });
  await writeFile(root + 'dist/index.html', page);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildApp();
