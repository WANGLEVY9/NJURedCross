/**
 * task-route — one place that turns a work item into its console deep link.
 *
 * The command palette, the notification drawer and the overview's "next action"
 * all resolve through this, so a notification and a palette hit land on the same
 * filtered view instead of three hand-built query strings.
 */
export { activitySourceKey, taskRoute, taskTarget } from '../../../public/app/console/task-route.js';
