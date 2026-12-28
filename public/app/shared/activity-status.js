/** Public lifecycle predicates. Kept free of DOM so both surfaces can read them. */
export const isClosedActivity = event => ['进行中','已结束'].includes(event?.status);