const cell = (s: string) => '"' + (/^[=+@\-\s＝＋－＠]/u.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
export function csvDownload(filename: string, rows: string[][]) {
  const csv = rows.map((r) => r.map(cell).join(',')).join('\r\n')
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="' + filename + '"',
      'Cache-Control': 'no-store',
    },
  })
}
