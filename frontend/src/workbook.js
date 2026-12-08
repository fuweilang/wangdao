function textWidth(value) {
  let width = 0;
  for (const char of String(value ?? "")) width += char.charCodeAt(0) > 255 ? 2.2 : 1.1;
  return width;
}

export async function downloadWorkbook(rows, filename, { sheetName, textColumns = [], maxWidth = 60 } = {}) {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = rows[0].map((_, index) => {
    const width = rows.reduce((max, row) => Math.max(max, textWidth(row[index])), 0);
    return { wch: Math.min(Math.max(Math.ceil(width) + 3, 12), maxWidth) };
  });
  for (let row = 1; row < rows.length; row += 1) {
    for (const col of textColumns) {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
      if (!cell) continue;
      cell.t = "s";
      cell.z = "@";
    }
  }
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, sheetName);
  XLSX.writeFile(book, filename);
}
