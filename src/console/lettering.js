// Shared live text for captions, scrollable lists and segmented readouts.
export function lettering(el, value) {
  if (el.dataset.lettering === value) return;
  el.dataset.lettering = value;
  el.textContent = value;
}
