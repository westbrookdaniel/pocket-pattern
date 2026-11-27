import { tabs } from '@ui-sdk/core/tabs';
import { createParts, wrappedButton } from '@ui-sdk/web';
createParts(tabs, {
  root: { tag: 'track-bank', display: 'block' },
  list: { tag: 'track-list', display: 'block' },
  tab: { tag: 'track-tab', target: wrappedButton, display: 'contents' },
  panel: { tag: 'track-panel', display: 'block' },
});
