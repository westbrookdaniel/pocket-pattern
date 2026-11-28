export const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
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
