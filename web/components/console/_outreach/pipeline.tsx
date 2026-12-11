/**
 * pipeline 切片的对外面（SPEC §1.1）。
 *
 * dispatcher 只从这里取三个 region 组件；`pipeline/**` 的内部文件不对外暴露。
 * queues / showcase 切片**不得** import 本目录内部文件，共享小件一律走
 * `_outreach/bits.tsx`（缩略图回填 hook 也从那里取）。
 */
export { BoardRegion } from './pipeline/board';
export { PublicRegion } from './pipeline/public';
export { TasksRegion } from './pipeline/tasks';