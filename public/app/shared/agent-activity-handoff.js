import { activityKind, activityRegion } from './activity-taxonomy.js';
import { normalizeWorkspaceDraft, workspaceCategories } from './activity-workspace.js';
import { agentActivitySeed } from './agent-activity-draft.js';

export function agentActivityHandoff(task) {
  const confirmed = task?.taskType === 'conversation'
    ? task.status === 'result_ready'
    : Array.isArray(task?.steps) && task.steps.some(step =>
      step.id === 'configuration' && step.status === 'confirmed',
    );

  if (
    task?.mode !== 'activity' ||
    !confirmed ||
    !task.activityDraft
  ) {
    throw new Error('该任务尚无已保存、可带入的活动配置');
  }

  return agentActivitySeed(task.activityDraft);
}

// A saved task describes one slot. An explicitly named post needs a position
// row to keep its name. Never infer an owner, reviewer or approval from a task.
export function agentWorkspaceHandoff(task) {
  const seed = agentActivityHandoff(task);
  const region = activityRegion(seed);
  const center = activityKind({ center: seed.center, type: seed.category });
  const category = workspaceCategories(region).includes(center) ? center : '';
  const extra = seed.registrationLimit - seed.capacity;
  const checkLimit = extra > 10 || seed.registrationLimit > 100000;
  const slot = {
    date: seed.date,
    start: seed.startTime,
    end: seed.endTime,
    location: seed.location,
    work: seed.work,
    capacity: String(seed.capacity),
    flexibleCapacity: checkLimit ? '' : String(extra),
    serviceHours: String(seed.serviceHours),
    trainingHours: String(seed.trainingHours),
    travelHours: String(seed.travelHours),
  };
  const content = normalizeWorkspaceDraft({
    name: seed.name, region, category,
    description: seed.content,
    date: seed.date, endDate: seed.date,
    ...(seed.position
      ? { bookingMode: 'grouped', positions: [{ id: 'position-1', name: seed.position, ...slot }] }
      : { bookingMode: 'unified', ...slot }),
  });
  return { content, label: seed.category, limit: seed.registrationLimit, checkLimit };
}