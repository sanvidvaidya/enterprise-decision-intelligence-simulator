// Turns a CSV or JSON export into accounts the scorer can use. Rule: never
// invent a value. A row missing something the score needs is skipped and
// reported; an optional gap is left blank and the matching rule does not run.
import type { AccountManager, Contract, Customer, SupportTicket, UsageEvent } from '../types/simulator';

export interface UploadedDataset {
  customers: Customer[];
  contracts: Contract[];
  tickets: SupportTicket[];
  usage: UsageEvent[];
  accountManagers: AccountManager[];
}

export interface ImportResult {
  dataset: UploadedDataset;
  /** Rows left out, with the reason. */
  errors: string[];
  /** Things the user should know about rows that were kept. */
  warnings: string[];
}

type Row = Record<string, unknown>;
/** Where parseCsv keeps cells that have no column heading, so the row can be refused. */
const EXTRA = '__extra';

export function parseCsv(text: string): Row[] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field.trim() === '') { field = ''; quoted = true; }
    else if (ch === ',') { record.push(field.trim()); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      record.push(field.trim()); field = '';
      records.push(record); record = [];
    } else field += ch;
  }
  if (quoted) throw new Error('A quoted value is never closed. Check for a missing " mark.');
  record.push(field.trim());
  records.push(record);
  const rows = records.filter((r) => r.some((v) => v !== ''));
  if (rows.length < 2) throw new Error('Include a header row and at least one account.');
  const headers = rows[0];
  return rows.slice(1).map((r) => ({
    ...Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])),
    [EXTRA]: r.slice(headers.length).filter(Boolean).join(', '),
  }));
}

export function parseAccounts(text: string): Row[] {
  const t = text.trim().replace(/^\uFEFF/, '');
  if (!/^[[{]/.test(t)) return parseCsv(t);
  let data: unknown;
  try { data = JSON.parse(t); } catch { throw new Error('This is not valid JSON.'); }
  const list = Array.isArray(data) ? data : (data as { customers?: unknown }).customers;
  if (!Array.isArray(list) || list.length === 0) throw new Error('JSON must be a list of accounts, or have a "customers" list.');
  if (list.some((r) => typeof r !== 'object' || r === null)) throw new Error('Each account in the JSON must be an object.');
  return list as Row[];
}

/** "$85,000", "85000.50" and "85k" are numbers. Anything else is null, and so is "85.000": in much of the world that means 85,000. */
export function parseAmount(raw: string): number | null {
  const m = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*([km])?$/i.exec(raw.replace(/\s*USD$/i, '').trim());
  if (!m || (m[2]?.length === 4 && !m[3])) return null;
  const scale = { k: 1_000, m: 1_000_000 }[(m[3] ?? '').toLowerCase()] ?? 1;
  return Number(m[1].replace(/,/g, '') + (m[2] ?? '')) * scale;
}

const iso = (y: number, m: number, d: number): string | null => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
    ? date.toISOString().slice(0, 10)
    : null;
};

/** Returns YYYY-MM-DD, or null when the date is invalid or could be read two ways (03/04/2027). */
export function parseDate(raw: string): string | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:T.*)?$/.exec(raw);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (!m) return null;
  const [a, b, y] = [+m[1], +m[2], +m[3]];
  if (a > 12) return iso(y, b, a);
  if (b > 12 || a === b) return iso(y, a, b);
  return null;
}

const normalise = (row: Row): Record<string, string> =>
  Object.fromEntries(
    Object.entries(row).map(([k, v]) => [k.trim().toLowerCase().replace(/[\s-]+/g, '_'), v == null ? '' : String(v).trim()]),
  );
const pick = (row: Record<string, string>, ...keys: string[]): string => keys.map((k) => row[k]).find((v) => v) ?? '';

export function buildDataset(rows: Row[], today: Date): ImportResult {
  const out: UploadedDataset = { customers: [], contracts: [], tickets: [], usage: [], accountManagers: [] };
  const errors: string[] = [];
  const warnings: string[] = [];
  const managers = new Map<string, string>();
  const todayIso = today.toISOString().slice(0, 10);
  const monthAgo = new Date(today);
  monthAgo.setUTCDate(monthAgo.getUTCDate() - 30);
  const names = new Map<string, number>();
  let noUsage = 0, noPrevious = 0, noTickets = 0, passed = 0;

  rows.map(normalise).forEach((row, i) => {
    const name = pick(row, 'customer_name', 'name', 'company', 'account', 'account_name');
    const problems: string[] = [];
    if (!name) problems.push('no account name');
    if (row[EXTRA]) problems.push('more values than column headings, put quotes around any value that has a comma in it, like "85,000"');
    const currency = pick(row, 'currency', 'currency_code');
    if (currency && !/^(usd|us\$|\$)$/i.test(currency)) problems.push(`currency is "${currency}", but only US dollars can be scored`);

    const rawValue = pick(row, 'annual_contract_value', 'arr', 'acv', 'revenue');
    const value = parseAmount(rawValue);
    if (value === null) problems.push(rawValue ? `contract value "${rawValue}" is not a clear dollar amount, write it like 85000` : 'no annual_contract_value');

    const rawDate = pick(row, 'renewal_date', 'renewal', 'contract_end_date');
    const renewal = parseDate(rawDate);
    if (!renewal) problems.push(rawDate ? `renewal date "${rawDate}" is unclear, use YYYY-MM-DD` : 'no renewal_date');

    const count = (label: string, ...keys: string[]): number | null => {
      const raw = pick(row, ...keys);
      if (!raw) return null;
      const n = parseAmount(raw);
      if (n === null || !Number.isInteger(n)) { problems.push(`${label} "${raw}" is not a whole number`); return null; }
      return n;
    };
    const seats = count('seats', 'seats_purchased', 'seats');
    const active = count('active users', 'active_users', 'users');
    const previous = count('previous active users', 'previous_active_users');
    const critical = count('critical tickets', 'critical_tickets');
    const employees = count('employees', 'employee_count', 'employees');
    if (seats === 0) problems.push('seats must be more than 0');

    if (problems.length || value === null || !renewal) {
      errors.push(`Row ${i + 1}${name ? ` (${name})` : ''}: ${problems.join('; ')}.`);
      return;
    }

    names.set(name.toLowerCase(), (names.get(name.toLowerCase()) ?? 0) + 1);
    const id = `UPL-${String(i + 1).padStart(3, '0')}`;
    const manager = pick(row, 'account_manager', 'account_manager_name', 'owner');
    if (manager && !managers.has(manager)) managers.set(manager, `AM-${String(managers.size + 1).padStart(3, '0')}`);
    const rawSegment = pick(row, 'segment', 'tier').toLowerCase();

    out.customers.push({
      customer_id: id,
      customer_name: name,
      industry: pick(row, 'industry', 'sector') || 'Industry not given',
      segment: /mid/.test(rawSegment) ? 'Mid-Market' : /smb|small/.test(rawSegment) ? 'SMB' : /ent|large/.test(rawSegment) ? 'Enterprise' : 'Unspecified',
      employee_count: employees,
      region: pick(row, 'region') || 'Region not given',
      account_manager_id: managers.get(manager) ?? '',
      customer_status: 'Active',
      created_at: todayIso,
    });
    out.contracts.push({
      contract_id: `CON-${id}`,
      customer_id: id,
      contract_start_date: '',
      contract_end_date: renewal,
      annual_contract_value: value,
      renewal_date: renewal,
      contract_status: 'Active',
    });
    if (renewal < todayIso) passed++;

    if (seats !== null && active !== null) {
      const event = (suffix: string, date: string, users: number): UsageEvent => ({
        usage_event_id: `USE-${id}-${suffix}`, customer_id: id, event_date: date, active_users: users, seats_purchased: seats,
      });
      if (previous !== null) out.usage.push(event('previous', monthAgo.toISOString().slice(0, 10), previous));
      else noPrevious++;
      out.usage.push(event('latest', todayIso, active));
    } else noUsage++;

    if (critical === null) noTickets++;
    for (let t = 1; t <= Math.min(critical ?? 0, 100); t++) {
      out.tickets.push({
        ticket_id: `TKT-${id}-${t}`, customer_id: id, category: 'Uploaded', priority: 'Critical',
        ticket_status: 'Open', opened_at: todayIso, resolved_at: null,
      });
    }
  });

  out.accountManagers = [...managers].map(([full_name, account_manager_id]) => ({
    account_manager_id, full_name, email: '', region: '', active: 1,
  }));
  const say = (n: number, text: string) => { if (n) warnings.push(`${n} account${n === 1 ? '' : 's'}: ${text}`); };
  say([...names.values()].reduce((sum, n) => sum + (n > 1 ? n : 0), 0), 'the same name appears more than once. Each row is counted, so check for duplicates.');
  say(noUsage, 'no seats or active users given, so usage is not scored.');
  say(noPrevious, 'no previous_active_users given, so a drop in usage cannot be detected.');
  say(noTickets, 'no critical_tickets given, so support is not scored.');
  say(passed, 'the renewal date has already passed. Check these are current.');
  return { dataset: out, errors, warnings };
}
