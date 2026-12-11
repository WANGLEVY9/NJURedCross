/**
 * position-labels — one numbering scheme for positions across every console domain.
 *
 * Roster tables, hours review, the service workspace and the public registration
 * receipt must all call the same position 「岗位一」, so the label map is built once
 * here from the project's position plan rather than per page.
 */
export {
  buildPositionMap,
  buildPositionMapFromRows,
  createPositionLabels,
  labelPosition,
  numeral,
  positionCode,
  positionLabel,
  positionLegend,
} from '../../../public/app/shared/position-labels.js';