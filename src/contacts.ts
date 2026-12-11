import { readFileSync } from "node:fs";
import { normalizeText, readCsvObjects } from "./utils";

export const RELATIONS = ["referrer", "poster", "hiring_team", "alum", "former_colleague", "friend", "second_degree", "recruiter"] as const;
export type Relation = (typeof RELATIONS)[number];

/** Someone who can help at a company. Only people you actually know, or who posted the role, belong here. */
export interface Contact {
  name: string;
  company: string;
  relation: Relation;
  role?: string;
  channel?: string;
  /** What you share with them, in one line. Outreach templates use it as the opening. */
  context?: string;
}

function validate(rows: Array<Partial<Contact>>, path: string): Contact[] {
  const problems: string[] = [];
  rows.forEach((row, index) => {
    if (!row.name || !row.company) problems.push(`row ${index + 1}: name and company are required`);
    if (!row.relation || !(RELATIONS as readonly string[]).includes(row.relation)) problems.push(`row ${index + 1}: relation must be one of ${RELATIONS.join(", ")}`);
  });
  if (problems.length) throw new Error(`Invalid contacts in ${path}:\n- ${problems.join("\n- ")}`);
  return rows as Contact[];
}

/** Loads contacts from a JSON list or a CSV file with name, company, relation, role, channel and context columns. */
export function loadContacts(path: string): Contact[] {
  const text = readFileSync(path, "utf8");
  const rows = path.toLowerCase().endsWith(".csv") ? (readCsvObjects(text) as Array<Partial<Contact>>) : (JSON.parse(text) as Array<Partial<Contact>>);
  return validate(rows, path);
}

export function contactsAt(company: string, contacts: Contact[]) {
  const key = normalizeText(company);
  return contacts.filter((contact) => normalizeText(contact.company) === key);
}

/** The contact whose relation carries the most weight, or undefined if you know nobody there. */
export function bestContact(company: string, contacts: Contact[], weights: Partial<Record<Relation, number>>) {
  return contactsAt(company, contacts)
    .slice()
    .sort((a, b) => (weights[b.relation] ?? 0) - (weights[a.relation] ?? 0))[0];
}

export function firstName(contact: Contact) {
  return contact.name.trim().split(/\s+/)[0] ?? contact.name;
}
