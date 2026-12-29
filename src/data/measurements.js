// Every measurement the app knows: label, unit, plausible range, and its nflverse combine column.
export const MEASUREMENTS = {
  height: { label: 'Height', min: 62, max: 84, combine: 'ht' },
  weight: { label: 'Weight', unit: 'lb', min: 140, max: 420, combine: 'wt' },
  arm: { label: 'Arm length', unit: 'in', min: 27, max: 39 },
  hand: { label: 'Hand size', unit: 'in', min: 7, max: 12.5 },
  wingspan: { label: 'Wingspan', unit: 'in', min: 66, max: 92 },
  forty: { label: '40-yard dash', unit: 's', min: 4.1, max: 6.2, combine: 'forty' },
  tenSplit: { label: '10-yard split', unit: 's', min: 1.4, max: 2.2 },
  vertical: { label: 'Vertical jump', unit: 'in', min: 15, max: 50, combine: 'vertical' },
  broad: { label: 'Broad jump', unit: 'in', min: 70, max: 150, combine: 'broad_jump' },
  threeCone: { label: 'Three-cone drill', unit: 's', min: 6.2, max: 9.5, combine: 'cone' },
  shuttle: { label: 'Short shuttle', unit: 's', min: 3.7, max: 6, combine: 'shuttle' },
  bench: { label: 'Bench press', unit: 'reps', min: 0, max: 55, combine: 'bench' },
};
export const TYPES = { combine: 'Combine', proday: 'Pro day', school: 'School listed', reported: 'Reported' };
export const STATUSES = { senior: 'Senior', declared: 'Declared', eligible: 'Eligible (undeclared)', returning: 'Returning to school' };
