const secondary = new Set([
  'Song track',
  'Music jam',
  'Jam menu',
  'Load and save',
  'Screen menu',
  'Video track',
  'CD player',
  'World view',
  'Set author',
  'Edit sample',
  'Sample editor',
  'Riff editor',
  'File actions',
]);
export async function click(page, name) {
  const key = page.getByRole('button', { name, exact: true });
  if (secondary.has(name) && !(await key.first().isVisible()))
    await page.getByRole('button', { name: 'Options', exact: true }).click();
  await key.click();
}
export async function fileCommand(page, name) {
  if (
    !(await page.getByRole('button', { name: 'Select song slot 1', exact: true }).isVisible()) &&
    !(await page.getByRole('button', { name: 'Load song slot', exact: true }).isVisible())
  )
    await click(page, 'Load and save');
  await click(page, 'Screen menu');
  await click(page, name);
}
export async function navigate(page, view) {
  if (await page.getByRole('button', { name: 'Jam menu', exact: true }).isVisible())
    await page.keyboard.press('Escape');
  if (view === 'Song') return click(page, 'Song track');
  if (view === 'Jam') return click(page, 'Music jam');
  await click(page, 'Options');
  await click(
    page,
    {
      Voice: 'Voice recorder',
      Riff: 'Riff parameters',
      Samples: 'Sample parameters',
      Video: 'Video parameters',
      Mixer: 'Channel mixer',
    }[view],
  );
}
export async function switchSong(page, name) {
  await fileCommand(page, 'Song memory');
  await click(page, name);
}
