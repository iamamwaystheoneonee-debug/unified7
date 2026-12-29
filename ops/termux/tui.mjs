const MIN_WIDTH = 38
const MAX_WIDTH = 76

function wrap(value, width) {
  const words = String(value).replace(/[\p{Cc}\p{Cf}]/gu, '?').split(/\s+/)
  const lines = []
  let line = ''
  for (const word of words) {
    if (word.length > width) {
      if (line) { lines.push(line); line = '' }
      for (let offset = 0; offset < word.length; offset += width) lines.push(word.slice(offset, offset + width))
      continue
    }
    if (!line) line = word
    else if ((line + ' ' + word).length <= width) line += ' ' + word
    else { lines.push(line); line = word }
  }
  if (line) lines.push(line)
  return lines.length ? lines : ['']
}

export function renderPanel(title, rows = [], requestedWidth) {
  const width = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH,
    requestedWidth ?? Math.max(title.length, ...rows.map(row => String(row).length))))
  const body = rows.flatMap(row => wrap(row, width))
  const border = '═'.repeat(width + 2)
  const line = value => '║ ' + value.padEnd(width) + ' ║'
  return [
    '╔' + border + '╗',
    line(title),
    '╠' + border + '╣',
    ...body.map(line),
    '╚' + border + '╝'
  ].join('\n')
}

export function showPanel(title, rows = [], requestedWidth) {
  if (process.stdout.isTTY) process.stdout.write('\u001b[2J\u001b[H')
  process.stdout.write(renderPanel(title, rows, requestedWidth) + '\n')
}
