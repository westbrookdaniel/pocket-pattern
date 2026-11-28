export async function loadSamples(ctx, events, loadSample) {
  const ids = new Set(
    events
      .filter((event) => event.instrument === 'Sample' && !event.modulator)
      .map((event) => event.sampleId),
  );
  const buffers = new Map();
  for (const id of ids) {
    const buffer = id && (await loadSample?.(ctx, id));
    if (!buffer)
      throw new Error(id ? `Could not load sample ${id}.` : 'A sample note is missing its sample.');
    buffers.set(id, buffer);
  }
  return buffers;
}
