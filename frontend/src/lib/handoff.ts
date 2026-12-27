/** Turns a tested plan into a task list other tools can import. */
export interface PlanTask { account: string; subject: string; due: string; owner: string; notes: string }

/** Quotes every value, and stops a spreadsheet running a value as a formula. */
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;

export function tasksCsv(tasks: PlanTask[]): string {
  const rows = tasks.map((t) => [t.subject, t.due, 'High', 'Not Started', t.account, t.owner, t.notes]);
  return [['Subject', 'Due Date', 'Priority', 'Status', 'Account', 'Assigned To', 'Description'], ...rows]
    .map((r) => r.map(cell).join(',')).join('\r\n');
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
