/** One value of a CSV file, quoted when it needs to be. */
function cell(value) {
    let text = String(value ?? '');
    // Excel runs a text that starts with one of these as a formula. The ' in front makes it show as plain text.
    if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows (lists of values, the headings first) as a CSV file. The mark at the start tells Excel it is UTF-8. */
export const toCsv = (rows) => `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
