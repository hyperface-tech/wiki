/**
 * What changed between two renders of a page, drawn on the page itself the way Docmost's history does:
 * a block that is new is shaded green, one that is gone is shaded red and struck through, and in a
 * paragraph or heading whose words changed the words are marked where they stand.
 *
 * Both inputs must already be sanitized: the blocks are kept as they are and written back out, so this
 * adds only its own wrappers (`history-ins`, `history-del`) and never anything that came from the page.
 */

/** Blocks whose text is read as running prose, and so can be compared word by word. */
const PROSE_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI'])

/** Blocks made of blocks, compared item by item so one changed item does not mark its neighbours. */
const LIST_TAGS = new Set(['UL', 'OL'])

/** Beyond this many cells the table that aligns two lists costs more than the answer is worth. */
const MAX_CELLS = 4_000_000

function blocksOf(html) {
  return [...new DOMParser().parseFromString(html ?? '', 'text/html').body.children]
}

/**
 * The longest run of items two lists share, as the edit that turns `a` into `b`: `eq`, `del` (only in
 * `a`) and `ins` (only in `b`), in order. Null when the lists are too big to align.
 */
export function align(a, b, same) {
  const n = a.length
  const m = b.length
  if ((n + 1) * (m + 1) > MAX_CELLS) {
    return null
  }
  // -> lengths[i][j]: the longest run shared by a[i..] and b[j..]
  const lengths = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lengths[i][j] = same(a[i], b[j])
        ? lengths[i + 1][j + 1] + 1
        : Math.max(lengths[i + 1][j], lengths[i][j + 1])
    }
  }
  const ops = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (same(a[i], b[j])) {
      ops.push({ type: 'eq', a: a[i], b: b[j] })
      i++
      j++
    } else if (lengths[i + 1][j] >= lengths[i][j + 1]) {
      ops.push({ type: 'del', a: a[i] })
      i++
    } else {
      ops.push({ type: 'ins', b: b[j] })
      j++
    }
  }
  for (; i < n; i++) {
    ops.push({ type: 'del', a: a[i] })
  }
  for (; j < m; j++) {
    ops.push({ type: 'ins', b: b[j] })
  }
  return ops
}

/**
 * A block's identity: its tag, its words and where its links and pictures point. Markup that differs
 * only in how it was wrapped (an anchor on a heading, a span, a class) is the same block, which is
 * what keeps an edit that changed nothing readable from lighting the whole page up.
 */
function keyOf(el) {
  const targets = [...el.querySelectorAll('[href],[src]')]
    .map((n) => n.getAttribute('href') ?? n.getAttribute('src'))
    .join(' ')
  return `${el.tagName}|${el.textContent.replace(/\s+/g, ' ').trim()}|${targets}`
}

/** How much of the longer text the two share, in words: 1 for the same words, 0 for none. */
function similarity(x, y) {
  const a = new Set(textOf(x).split(' '))
  const b = new Set(textOf(y).split(' '))
  let shared = 0
  for (const word of a) {
    shared += b.has(word) ? 1 : 0
  }
  return shared / Math.max(a.size, b.size, 1)
}

/** A removed block and an added one that are plausibly the same block, edited. */
function isEdit(before, after) {
  return (
    before.tagName === after.tagName &&
    (PROSE_TAGS.has(after.tagName) || LIST_TAGS.has(after.tagName)) &&
    similarity(before, after) >= 0.5
  )
}

function textOf(el) {
  return el.textContent.replace(/\s+/g, ' ').trim()
}

function textNodesOf(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes = []
  while (walker.nextNode()) {
    nodes.push(walker.currentNode)
  }
  return nodes
}

/** The text node holding `offset` characters into the element's text, and where in it that falls. */
function locate(root, offset) {
  let seen = 0
  const nodes = textNodesOf(root)
  for (const node of nodes) {
    if (offset <= seen + node.length) {
      return { node, at: offset - seen }
    }
    seen += node.length
  }
  const last = nodes.at(-1)
  return last ? { node: last, at: last.length } : null
}

function markWord(className, tag, text) {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = text
  return el
}

/**
 * `after` with its words marked against `before`: new ones in `<ins>`, gone ones in `<del>`.
 *
 * The marks are laid over a copy of `after` rather than rebuilt from its text, so bold, links and
 * code in the words that stayed are kept as they were.
 */
function wordsDiff(before, after) {
  const shell = after.cloneNode(true)
  const ops = align(
    before.textContent.split(/(\s+)/).filter(Boolean),
    after.textContent.split(/(\s+)/).filter(Boolean),
    (x, y) => x === y
  )
  if (!ops) {
    return shell
  }
  // -> Offsets into the new text, then applied last to first so each one is still where it was measured
  const edits = []
  let pos = 0
  for (const op of ops) {
    if (op.type === 'del') {
      const last = edits.at(-1)
      if (last?.type === 'del' && last.at === pos) {
        last.text += op.a
      } else {
        edits.push({ type: 'del', at: pos, text: op.a })
      }
    } else {
      const end = pos + op.b.length
      const last = edits.at(-1)
      if (op.type === 'ins' && last?.type === 'ins' && last.end === pos) {
        last.end = end
      } else if (op.type === 'ins') {
        edits.push({ type: 'ins', at: pos, end })
      }
      pos = end
    }
  }
  for (const edit of edits.reverse()) {
    if (edit.type === 'del') {
      const spot = locate(shell, edit.at)
      if (spot) {
        spot.node.splitText(spot.at)
        spot.node.after(markWord('history-del-word', 'del', edit.text))
      }
      continue
    }
    // -> An inserted run may cross an element boundary, so each text node in it is wrapped on its own
    const from = locate(shell, edit.at)
    const to = locate(shell, edit.end)
    if (!from || !to) {
      continue
    }
    const range = document.createRange()
    range.setStart(from.node, from.at)
    range.setEnd(to.node, to.at)
    const inside = textNodesOf(range.commonAncestorContainer).filter((n) => range.intersectsNode(n))
    for (const node of inside.reverse()) {
      const start = node === from.node ? from.at : 0
      const end = node === to.node ? to.at : node.length
      if (end > start) {
        const target = node.splitText(start)
        target.splitText(end - start)
        const wrapper = markWord('history-ins-word', 'ins', '')
        target.replaceWith(wrapper)
        wrapper.append(target)
      }
    }
  }
  return shell
}

function wrap(kind, el) {
  const box = document.createElement('div')
  box.className = `history-${kind}`
  box.append(el.cloneNode(true))
  return box
}

/**
 * @param {string} oldHtml The older render, sanitized.
 * @param {string} newHtml The newer render, sanitized.
 * @returns {{ html: string, changed: boolean }} The newer page with the changes marked on it.
 */
export function highlightChanges(oldHtml, newHtml) {
  const out = document.createElement('div')
  const changed = diffInto(out, blocksOf(oldHtml), blocksOf(newHtml))
  return { html: changed === null ? newHtml : out.innerHTML, changed: Boolean(changed) }
}

/** Appends the marked-up `after` blocks to `target`. Null when the lists were too big to align. */
function diffInto(target, before, after) {
  const ops = align(before, after, (x, y) => keyOf(x) === keyOf(y))
  if (!ops) {
    return null
  }
  let changed = false
  for (let k = 0; k < ops.length;) {
    if (ops[k].type === 'eq') {
      target.append(ops[k].b.cloneNode(true))
      k++
      continue
    }
    // -> A run of changes between two stretches that stayed: what went and what came, side by side
    const gone = []
    const came = []
    for (; k < ops.length && ops[k].type !== 'eq'; k++) {
      ;(ops[k].type === 'del' ? gone : came).push(ops[k])
    }
    changed = true
    // -> Paired in order by likeness, so a block that moved a little is not matched to its neighbour
    const pairs = align(
      gone.map((g) => g.a),
      came.map((c) => c.b),
      isEdit
    )
    for (const op of pairs ?? []) {
      if (op.type !== 'eq') {
        target.append(wrap(op.type === 'del' ? 'del' : 'ins', op.type === 'del' ? op.a : op.b))
      } else if (LIST_TAGS.has(op.b.tagName)) {
        const shell = op.b.cloneNode(false)
        diffInto(shell, [...op.a.children], [...op.b.children])
        target.append(shell)
      } else {
        target.append(wordsDiff(op.a, op.b))
      }
    }
  }
  return changed
}
