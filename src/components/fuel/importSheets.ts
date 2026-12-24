export type Cell = string | number | Date | null;
export type Sheet = { name: string; rows: Cell[][] };
export type Kind = "sales" | "readings" | "deliveries" | "clients" | "fleet" | "payments";
export type Target = { key: string; label: string; required?: boolean; words: string[] };

const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const fuels = [
  { type: "Petrol", words: ["petrol", "pms", "super", "unleaded"] },
  { type: "Diesel", words: ["diesel", "ago", "gasoil"] },
  { type: "Kerosene", words: ["kerosene", "ik", "dpk", "paraffin"] },
];
export const fuelColumns = fuels.map(fuel => fuel.type);

export const targets: Record<Kind, Target[]> = {
  sales: [
    { key: "day", label: "Date", required: true, words: ["date", "day"] },
    { key: "label", label: "Shift", words: ["shift"] },
    { key: "fuelType", label: "Fuel", words: ["fuel", "product", "grade"] },
    { key: "litres", label: "Litres sold", words: ["litres", "liters", "volume", "qty", "quantity", "ltrs"] },
    { key: "amount", label: "Sales amount", words: ["amount", "sales", "value", "kes", "total"] },
    { key: "price", label: "Price per litre", words: ["price", "rate", "pump price"] },
    { key: "cash", label: "Cash", words: ["cash"] },
    { key: "mpesa", label: "M-Pesa", words: ["mpesa", "m-pesa", "till", "paybill"] },
    { key: "bank", label: "Bank and card", words: ["bank", "card", "pdq", "visa"] },
    { key: "credit", label: "Fleet credit", words: ["credit", "fleet", "invoice", "debtors"] },
    { key: "expenses", label: "Expenses", words: ["expense", "expenses", "petty"] },
  ],
  readings: [
    { key: "day", label: "Date, if each row has one", words: ["date"] },
    { key: "nozzle", label: "Nozzle", required: true, words: ["nozzle", "pump"] },
    { key: "fuelType", label: "Fuel", required: true, words: ["fuel type", "fuel", "product", "grade"] },
    { key: "electronicOpening", label: "Electronic opening", required: true, words: ["electronic open"] },
    { key: "electronicClosing", label: "Electronic closing", required: true, words: ["electronic clos"] },
    { key: "cashOpening", label: "Cash opening", required: true, words: ["cash open"] },
    { key: "cashClosing", label: "Cash closing", required: true, words: ["cash clos"] },
    { key: "manualOpening", label: "Manual opening", words: ["manual open"] },
    { key: "manualClosing", label: "Manual closing", words: ["manual clos"] },
  ],
  deliveries: [
    { key: "day", label: "Delivery date", required: true, words: ["date", "day"] },
    { key: "reference", label: "Delivery note or invoice no.", required: true, words: ["delivery note", "invoice", "dn", "reference", "ref", "note"] },
    { key: "supplier", label: "Supplier", required: true, words: ["supplier", "vendor", "company"] },
    { key: "fuelType", label: "Fuel", words: ["fuel", "product", "grade"] },
    { key: "tank", label: "Tank", words: ["tank"] },
    { key: "litres", label: "Litres received", required: true, words: ["received", "litres", "liters", "qty", "quantity", "volume"] },
    { key: "ordered", label: "Litres ordered", words: ["ordered"] },
    { key: "costPerLitre", label: "Cost per litre", words: ["cost per litre", "unit cost", "cost", "price", "rate"] },
    { key: "value", label: "Total value", words: ["value", "amount", "total"] },
    { key: "transportCost", label: "Transport cost", words: ["transport", "freight", "haulage"] },
    { key: "transporter", label: "Transporter", words: ["transporter", "carrier"] },
    { key: "paid", label: "Paid (yes or no)", words: ["paid", "status"] },
  ],
  clients: [
    { key: "name", label: "Client name", required: true, words: ["client", "name", "customer", "company"] },
    { key: "opening", label: "Balance owed at the start", words: ["opening", "balance", "owed", "b/f", "bf"] },
    { key: "creditLimit", label: "Credit limit", words: ["limit", "credit limit"] },
    { key: "kraPin", label: "KRA PIN", words: ["kra", "pin"] },
    { key: "phone", label: "Phone", words: ["phone", "tel", "mobile"] },
    { key: "contactName", label: "Contact person", words: ["contact"] },
    { key: "vehicles", label: "Vehicles", words: ["vehicle", "vehicles", "reg", "plates"] },
  ],
  fleet: [
    { key: "day", label: "Date", required: true, words: ["date", "day"] },
    { key: "client", label: "Client name or code", required: true, words: ["client", "customer", "company", "account"] },
    { key: "fuelType", label: "Fuel", required: true, words: ["fuel", "product", "grade"] },
    { key: "litres", label: "Litres", words: ["litres", "liters", "qty", "quantity", "volume"] },
    { key: "amount", label: "Amount", required: true, words: ["amount", "value", "kes", "total"] },
    { key: "vehicle", label: "Vehicle", words: ["vehicle", "reg", "plate"] },
    { key: "reference", label: "Invoice no.", words: ["invoice", "lpo", "reference", "ref", "voucher"] },
  ],
  payments: [
    { key: "day", label: "Date paid", required: true, words: ["date", "day"] },
    { key: "client", label: "Client name or code", required: true, words: ["client", "customer", "company", "account"] },
    { key: "amount", label: "Amount", required: true, words: ["amount", "paid", "kes", "value"] },
    { key: "method", label: "Method", words: ["method", "mode", "type", "channel"] },
    { key: "reference", label: "Reference", words: ["reference", "ref", "code", "cheque", "transaction"] },
  ],
};

export function plain(value: unknown): Cell {
  if (value == null) return null;
  if (value instanceof Date || typeof value === "number" || typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "object") {
    const item = value as { result?: unknown; richText?: { text: string }[]; text?: string; error?: string };
    if ("result" in item) return plain(item.result);
    if (item.richText) return item.richText.map(part => part.text).join("");
    if (typeof item.text === "string") return item.text;
  }
  return null;
}

export async function readFile(file: File): Promise<Sheet[]> {
  if (/\.csv$/i.test(file.name)) return [{ name: file.name.replace(/\.csv$/i, ""), rows: parseCsv(await file.text()) }];
  const { Workbook } = await import("exceljs");
  const book = new Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  return book.worksheets.filter(sheet => sheet.state !== "hidden" && sheet.actualRowCount > 0).map(sheet => {
    const rows: Cell[][] = [];
    sheet.eachRow({ includeEmpty: true }, (row, number) => {
      const values = Array.isArray(row.values) ? row.values.slice(1) : [];
      rows[number - 1] = values.map(plain);
    });
    return { name: sheet.name, rows: Array.from(rows, row => row ?? []) };
  });
}

function parseCsv(text: string): Cell[][] {
  const rows: Cell[][] = [];
  let row: Cell[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += char;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.map(cells => cells.map(cell => cell === "" ? null : cell));
}

const text = (cell: Cell) => cell == null ? "" : cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell).trim();

export const readingHeader = (sheet: Sheet) => sheet.rows.slice(0, 60).findIndex(row => (row ?? []).some(cell => /^nozzles?$/i.test(text(cell))));

export function headerRow(sheet: Sheet, kind?: Kind) {
  if (kind === "readings" && readingHeader(sheet) >= 0) return readingHeader(sheet);
  for (let index = 0; index < Math.min(sheet.rows.length, 15); index++) {
    const cells = sheet.rows[index].map(text).filter(Boolean);
    if (cells.length >= 2 && cells.filter(cell => /[a-z]/i.test(cell)).length >= Math.ceil(cells.length / 2)) return index;
  }
  return 0;
}

export function headers(sheet: Sheet, at: number, kind?: Kind) {
  const above = kind === "readings" && at > 0 ? sheet.rows[at - 1] ?? [] : [];
  let group = "";
  return (sheet.rows[at] ?? []).map((cell, index) => {
    const name = text(cell) || `Column ${index + 1}`;
    if (text(above[index])) group = text(above[index]);
    return group && /open|clos/i.test(name) ? `${group} ${name}` : name;
  });
}

export function columnNames(sheets: Sheet[], header: number, kind: Kind) {
  const all: { name: string; example: string }[] = [];
  for (const sheet of sheets) {
    if (kind === "readings" && readingHeader(sheet) < 0) continue;
    const top = kind === "readings" ? readingHeader(sheet) : header;
    headers(sheet, top, kind).forEach((name, index) => {
      const example = sheet.rows.slice(top + 1, top + 40).map(row => text(row?.[index] ?? null)).find(Boolean) ?? "";
      const known = all.find(item => item.name === name);
      if (!known && (example || !/^Column \d+$/.test(name))) all.push({ name, example });
      else if (known && !known.example) known.example = example;
    });
  }
  return all;
}

const normal = (value: string) => value.toLowerCase().replace(/[^a-z0-9/ -]/g, " ").replace(/\s+/g, " ").trim();

export function guess(kind: Kind, names: string[], layout: "columns" | "rows") {
  const map: Record<string, string> = {};
  const used = new Set<string>();
  const pick = (key: string, test: (name: string) => boolean) => {
    const found = names.find(name => !used.has(name) && test(normal(name)));
    if (found) { map[key] = found; used.add(found); }
  };
  if (kind === "readings") {
    for (const [part, words] of [["electronic", /electronic|meter|litre|volume/], ["cash", /cash|shilling|kes|amount/], ["manual", /manual|mechanical/]] as const)
      for (const [end, test] of [["Opening", /open/], ["Closing", /clos/]] as const)
        pick(`${part}${end}`, name => (part === "electronic" ? /electronic/.test(name) || (words.test(name) && !/manual|cash/.test(name)) : words.test(name)) && test.test(name));
  }
  if (kind === "sales" && layout === "columns") {
    for (const fuel of fuels) {
      const hasFuel = (name: string) => fuel.words.some(word => new RegExp(`(^|[^a-z])${word}([^a-z]|$)`).test(name));
      pick(`litres:${fuel.type}`, name => hasFuel(name) && /(litre|liter|ltr|vol|qty|l$|\(l\))/.test(name));
      pick(`amount:${fuel.type}`, name => hasFuel(name) && /(amount|kes|sales|value|shs|ksh)/.test(name));
      pick(`litres:${fuel.type}`, name => hasFuel(name));
    }
  }
  for (const target of targets[kind]) {
    if (kind === "sales" && layout === "columns" && ["fuelType", "litres", "amount", "price"].includes(target.key)) continue;
    for (const word of target.words) {
      if (map[target.key]) break;
      pick(target.key, name => name === word || new RegExp(`(^|[^a-z])${word.replace(/[-/]/g, "\\$&")}([^a-z]|$)`).test(name));
    }
  }
  return map;
}

export function isoDay(cell: Cell, sheetName: string, year: number): string {
  if (cell == null || cell === "") return "";
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  if (typeof cell === "number") {
    if (cell >= 1 && cell <= 31 && Number.isInteger(cell)) {
      const month = months.findIndex(name => sheetName.toLowerCase().includes(name));
      if (month >= 0) {
        const inName = sheetName.match(/(20\d{2})/);
        return `${inName ? inName[1] : year}-${String(month + 1).padStart(2, "0")}-${String(cell).padStart(2, "0")}`;
      }
      return String(cell);
    }
    if (cell > 30000 && cell < 80000) return new Date(Math.round((cell - 25569) * 86400000)).toISOString().slice(0, 10);
    return String(cell);
  }
  const value = cell.trim();
  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
  match = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (match) return `${match[3].length === 2 ? `20${match[3]}` : match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  match = value.match(/^(\d{1,2})[\s-]([a-z]{3})[a-z]*[\s-,]*(\d{4})?$/i);
  if (match && months.includes(match[2].toLowerCase())) return `${match[3] ?? year}-${String(months.indexOf(match[2].toLowerCase()) + 1).padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  if (/^\d{1,2}$/.test(value)) return isoDay(Number(value), sheetName, year);
  return value;
}

export type Plan = { kind: Kind; layout: "columns" | "rows"; map: Record<string, string>; header: number; year: number; sheets: string[] };
export type Built = { rows: Record<string, unknown>[]; skipped: number };

export function build(all: Sheet[], plan: Plan): Built {
  const rows: Record<string, unknown>[] = [];
  let skipped = 0;
  if (plan.kind === "readings") return readings(all, plan);
  for (const sheet of all.filter(item => plan.sheets.includes(item.name))) {
    const names = headers(sheet, plan.header);
    const column = (key: string) => plan.map[key] ? names.indexOf(plan.map[key]) : -1;
    const get = (cells: Cell[], key: string) => { const at = column(key); return at >= 0 ? cells[at] ?? null : null; };
    for (let index = plan.header + 1; index < sheet.rows.length; index++) {
      const cells = sheet.rows[index] ?? [];
      const mapped = Object.keys(plan.map).map(key => get(cells, key)).filter(cell => text(cell) !== "");
      if (!mapped.length) continue;
      const first = text(get(cells, plan.kind === "clients" ? "name" : "day"));
      const summary = plan.kind === "clients" ? /^(grand\s+)?totals?$/i.test(first) : /total|sum|b\/f|c\/f|balance/i.test(first);
      if (!first || summary) { skipped++; continue; }
      const line = index + 1;
      const base: Record<string, unknown> = { sheet: sheet.name, line };
      for (const target of targets[plan.kind]) {
        const cell = get(cells, target.key);
        base[target.key] = target.key === "day" ? isoDay(cell, sheet.name, plan.year) : cell instanceof Date ? cell.toISOString().slice(0, 10) : cell ?? "";
      }
      if (plan.kind === "sales" && plan.layout === "columns") {
        const money = { cash: base.cash, mpesa: base.mpesa, bank: base.bank, credit: base.credit, expenses: base.expenses };
        let attached = false;
        for (const fuel of fuelColumns) {
          const litres = get(cells, `litres:${fuel}`), amount = get(cells, `amount:${fuel}`);
          if (text(litres) === "" && text(amount) === "") continue;
          if (Number(String(litres ?? "0").replace(/,/g, "")) === 0 && Number(String(amount ?? "0").replace(/,/g, "")) === 0) continue;
          rows.push({ sheet: sheet.name, line, day: base.day, label: base.label, fuelType: fuel, litres: litres ?? "", amount: amount ?? "", ...(attached ? {} : money) });
          attached = true;
        }
        if (!attached && Object.values(money).some(value => text(value as Cell) !== "")) rows.push({ sheet: sheet.name, line, day: base.day, label: base.label, fuelType: "", ...money });
      } else rows.push(base);
    }
  }
  return { rows, skipped };
}

const readingKeys = ["electronicOpening", "electronicClosing", "cashOpening", "cashClosing", "manualOpening", "manualClosing"];
const amountOf = (value: unknown) => { const parsed = Number(String(value ?? "").replace(/[,\s]/g, "")); return String(value ?? "").trim() !== "" && Number.isFinite(parsed) ? parsed : NaN; };

function dateIn(cells: Cell[], sheetName: string, year: number) {
  const filled = cells.filter(cell => text(cell) !== "");
  if (!filled.length || filled.length > 4) return "";
  const named = filled.some(cell => /day|date/i.test(text(cell)));
  for (const cell of filled) {
    if (typeof cell === "number" && !(named && ((cell > 30000 && cell < 80000) || (cell >= 1 && cell <= 31)))) continue;
    const value = typeof cell === "string" ? cell.replace(/^(day|date)\s*[:.-]?\s*/i, "").replace(/^[a-z]+day,?\s+/i, "") : cell;
    const day = isoDay(value, sheetName, year);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  }
  return "";
}

function readings(all: Sheet[], plan: Plan): Built {
  const rows: Record<string, unknown>[] = [];
  let skipped = 0;
  for (const sheet of all.filter(item => plan.sheets.includes(item.name))) {
    const top = headerRow(sheet, "readings");
    const names = headers(sheet, top, "readings");
    const at = (key: string) => plan.map[key] ? names.indexOf(plan.map[key]) : -1;
    const nozzleAt = at("nozzle");
    if (nozzleAt < 0) continue;
    let current = "";
    for (const cells of sheet.rows.slice(0, top)) current = dateIn(cells ?? [], sheet.name, plan.year) || current;
    for (let index = 0; index < sheet.rows.length; index++) {
      const cells = sheet.rows[index] ?? [];
      const nozzle = text(cells[nozzleAt] ?? null);
      const values = readingKeys.map(key => at(key) >= 0 ? cells[at(key)] ?? null : null);
      const isReading = nozzle && !/^nozzles?$/i.test(nozzle) && values.some(value => Number.isFinite(amountOf(value)));
      if (!isReading) {
        if (index > top) { const found = dateIn(cells, sheet.name, plan.year); if (found) current = found; }
        if (nozzle && /total/i.test(nozzle)) skipped++;
        continue;
      }
      const own = at("day") >= 0 ? isoDay(cells[at("day")] ?? null, sheet.name, plan.year) : "";
      const row: Record<string, unknown> = { sheet: sheet.name, line: index + 1, day: own || current, nozzle, fuelType: text(at("fuelType") >= 0 ? cells[at("fuelType")] ?? null : null) };
      readingKeys.forEach((key, place) => { row[key] = values[place] ?? ""; });
      const litres = amountOf(row.electronicClosing) - amountOf(row.electronicOpening), amount = amountOf(row.cashClosing) - amountOf(row.cashOpening);
      row.litres = Number.isFinite(litres) ? Math.round(litres * 100) / 100 : "";
      row.amount = Number.isFinite(amount) ? Math.round(amount * 100) / 100 : "";
      rows.push(row);
    }
  }
  return { rows, skipped };
}
