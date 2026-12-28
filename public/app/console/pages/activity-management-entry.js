/** All activity management uses the unified workspace. Historical records are
 * adapted inside this workspace instead of routing back to the former page. */
export default async function activityManagementEntry(context,shell){
  const page=REGISTRATION_ENTRY_FLAGS.unifiedWorkspace?await import('./activity-workspace-page.js'):await import('./activity-center.js');
  return page.default(context,shell);
}
import {REGISTRATION_ENTRY_FLAGS} from '../../shared/registration-capabilities.js';
