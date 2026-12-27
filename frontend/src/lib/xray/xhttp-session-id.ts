// Client-side validation for xray-core #6258 sessionIDTable / sessionIDLength.

// Sizes of splithttp.PredefinedTable; any other table is a literal charset.
const PREDEFINED_TABLE_SIZES = new Map<string, number>([
  ['ALPHABET', 26],
  ['Alphabet', 52],
  ['BASE36', 36],
  ['Base62', 62],
  ['HEX', 16],
  ['alphabet', 26],
  ['base36', 36],
  ['hex', 16],
  ['number', 10],
]);
const MIN_SESSION_IDS = 2 ** 31;

/** Mirrors the core's roomSize: a table needs at least 2^31 IDs over its whole length range. */
export function validateSessionIDRoom(table: unknown, length: unknown): string | undefined {
  if (typeof table !== 'string' || table === '') return undefined;
  const size = PREDEFINED_TABLE_SIZES.get(table) ?? table.length;
  const [from, to = from] = String(length ?? '')
    .trim()
    .split('-')
    .map(Number);
  let ids = size === 1 ? to - from + 1 : 0;
  // Stopping at the minimum keeps the sum exact and a huge range from looping.
  for (let k = from; size > 1 && k <= to && ids < MIN_SESSION_IDS; k++) ids += size ** k;
  return from > 0 && ids >= MIN_SESSION_IDS ? undefined : 'sessionIDLengthTooShort';
}
