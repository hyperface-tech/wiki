import { align } from '@/helpers/htmlDiff'

/** Unchanged lines kept around each change, as GitHub shows. */
const CONTEXT = 3

/**
 * The changes between two sources as GitHub's history draws them: rows of context, added and removed
 * lines with both line numbers, and a `gap` row standing for each run of unchanged lines left out.
 * Identical sources give no rows at all.
 *
 * @param {string} before
 * @param {string} after
 * @returns {{ type: 'ctx'|'add'|'del'|'gap', oldNo?: number, newNo?: number, text?: string, hidden?: number }[]}
 */
export function diffLines(before, after) {
  // -> The newline ending the last line is a terminator, not another empty line
  const a = before === '' ? [] : before.replace(/\n$/, '').split('\n')
  const b = after === '' ? [] : after.replace(/\n$/, '').split('\n')
  const ops = align(a, b, (x, y) => x === y) ?? [
    ...a.map((text) => ({ type: 'del', a: text })),
    ...b.map((text) => ({ type: 'ins', b: text }))
  ]
  if (!ops.some((op) => op.type !== 'eq')) {
    return []
  }
  let oldNo = 0
  let newNo = 0
  const rows = ops.map((op) => {
    if (op.type === 'eq') {
      return { type: 'ctx', oldNo: ++oldNo, newNo: ++newNo, text: op.b }
    }
    return op.type === 'del'
      ? { type: 'del', oldNo: ++oldNo, text: op.a }
      : { type: 'add', newNo: ++newNo, text: op.b }
  })
  // -> Keep a row only when a change lies within CONTEXT rows of it
  const keep = new Uint8Array(rows.length)
  rows.forEach((row, i) => {
    if (row.type !== 'ctx') {
      for (let k = Math.max(0, i - CONTEXT); k <= Math.min(rows.length - 1, i + CONTEXT); k++) {
        keep[k] = 1
      }
    }
  })
  const out = []
  for (let i = 0; i < rows.length; i++) {
    if (keep[i]) {
      out.push(rows[i])
      continue
    }
    let j = i
    while (j < rows.length && !keep[j]) {
      j++
    }
    out.push({ type: 'gap', hidden: j - i })
    i = j - 1
  }
  return out
}

/**
 * Split view of `diffLines`: a run of removals meeting a run of additions is laid side by side, row
 * for row, and whichever side runs short is left blank.
 */
export function splitRows(rows) {
  const out = []
  for (let i = 0; i < rows.length;) {
    const row = rows[i]
    if (row.type === 'gap' || row.type === 'ctx') {
      out.push(row)
      i++
      continue
    }
    const dels = []
    const adds = []
    for (; i < rows.length && (rows[i].type === 'del' || rows[i].type === 'add'); i++) {
      ;(rows[i].type === 'del' ? dels : adds).push(rows[i])
    }
    for (let n = 0; n < Math.max(dels.length, adds.length); n++) {
      out.push({ type: 'pair', left: dels[n] ?? null, right: adds[n] ?? null })
    }
  }
  return out
}
