// Extended editors and modal dialogs expose their native controls to the same controller.
export function editorController(back) {
  let previous = new Set(),
    repeatAt = 0,
    frame;
  function poll(now) {
    frame = requestAnimationFrame(poll);
    if (document.hidden || document.querySelector('.ps-popup:not([hidden])')) return;
    const dialog = document.querySelector('dialog[open]');
    if (!dialog && !document.body.classList.contains('console-editor')) {
      previous.clear();
      return;
    }
    const pad = Array.from(navigator.getGamepads?.() ?? []).find(Boolean);
    if (!pad) {
      previous.clear();
      return;
    }
    const down = new Set(pad.buttons.flatMap((b, i) => (b.pressed ? [i] : [])));
    const changed = [...down].filter((i) => !previous.has(i) || (i >= 12 && now >= repeatAt));
    previous = down;
    if (!changed.length) return;
    const scope = dialog ?? document.body;
    const controls = [...scope.querySelectorAll('button,select,input,summary,textarea')].filter(
      (el) =>
        !el.disabled &&
        el.type !== 'hidden' &&
        el.getClientRects().length &&
        !el.closest('[inert],[hidden]'),
    );
    const active = document.activeElement,
      index = controls.indexOf(active);
    for (const i of changed) {
      if (i === 3) {
        if (dialog) {
          dialog.requestClose ? dialog.requestClose() : dialog.close();
        } else back();
        return;
      }
      if (!controls.length) return;
      if (i === 12 || i === 13 || index < 0) {
        controls[
          index < 0 ? 0 : (index + controls.length + (i === 12 ? -1 : 1)) % controls.length
        ].focus();
      } else if (i === 0) {
        if (active.tagName === 'SELECT') {
          active.selectedIndex = (active.selectedIndex + 1) % active.options.length;
          active.dispatchEvent(new Event('change', { bubbles: true }));
        } else active.click();
      } else if (i === 14 || i === 15) {
        const delta = i === 14 ? -1 : 1;
        if (active.tagName === 'SELECT') {
          active.selectedIndex = Math.max(
            0,
            Math.min(active.options.length - 1, active.selectedIndex + delta),
          );
          active.dispatchEvent(new Event('change', { bubbles: true }));
        } else if (['number', 'range'].includes(active.type)) {
          if (delta > 0) active.stepUp();
          else active.stepDown();
          active.dispatchEvent(new Event('input', { bubbles: true }));
          active.dispatchEvent(new Event('change', { bubbles: true }));
        } else controls[(index + controls.length + delta) % controls.length].focus();
      }
      if (i >= 12) repeatAt = now + 180;
    }
  }
  // Avoid polling on devices without controllers.
  window.addEventListener('gamepadconnected', () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(poll);
  });
  if (Array.from(navigator.getGamepads?.() ?? []).some(Boolean))
    frame = requestAnimationFrame(poll);
}
