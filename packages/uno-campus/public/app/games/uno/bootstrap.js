// The static graph keeps initial rendering in the page's module lifecycle.
// The offline builder calls the same mountTable() without loading a network observer.
import { observePageResources, timeBrowserPhase } from '../../../../../../public/app/core/telemetry.js';
import { mountTable } from './ui.js';

observePageResources();
try {
  await timeBrowserPhase('/games/uno', 'render', mountTable);
} catch (error) {
  // The first-hand loader already explains a failed image and offers retry.
  if (!document.getElementById('startup')?.dataset.error) throw error;
}
