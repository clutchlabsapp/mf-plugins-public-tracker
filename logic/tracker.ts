// What a tracker shows: which tasks it picks, and which of their details
// leave MissionFlow. Everything the page and the preview show comes from
// contents(), so nothing else about a task can reach either.
import { records, schema } from "mission-flow"

export const TRACKER = "publictracker__tracker"

// An endpoint may answer with 1 MB. These keep a page well under it.
const PAGE_SIZE = 200
const MOST_TASKS = 600
const MOST_NOTES = 1000
const MOST_CHARACTERS = 300_000

export interface Status { value: string; label: string }

export interface Task {
  title: string
  heading: string
  month?: string
  dueDate?: string
  priority?: string
  initiative?: string
  group?: string
  owner?: string
  notes?: string
}

// What MissionFlow calls each detail a page can show.
export interface Labels {
  title: string
  status: string
  dueDate: string
  priority: string
  initiative: string
  group: string
  owner: string
  notes: string
}

export interface Contents {
  title: string
  introduction: string
  layout: "board" | "roadmap"
  headings: string[]
  labels: Labels
  tasks: Task[]
  more: boolean
}

// The task's fields and choices as MissionFlow has them, so a page shows a
// status, a priority and each detail's name just as people see them in it.
export function taskFields() {
  const fields: any[] = schema.get("task").fields
  const field = (name: string) => fields.find((f) => f.apiName === name)
  const label = (name: string, fallback: string) => field(name)?.label ?? fallback
  const choices = (name: string): Status[] =>
    (field(name)?.picklistValues ?? []).filter((v: any) => v.active !== false).map((v: any) => ({ value: v.value, label: v.label }))
  const labels: Labels = {
    title: label("subject", "Subject"), status: label("status", "Status"), dueDate: label("dueDate", "Due Date"),
    priority: label("priority", "Priority"), initiative: label("initiative", "Initiative"), group: label("group", "Group"),
    owner: "Owner", notes: label("notes", "Notes"),
  }
  return { labels, statuses: choices("status"), priorities: new Map(choices("priority").map((c) => [c.value, c.label])) }
}

// The statuses a tracker shows, in its order: one on each line, as MissionFlow
// names them, such as In Progress. Blank shows every status. A line that
// names no status is in unknown, for beforeSave to point out.
export function readStatuses(text: string | null | undefined, all: Status[]): { statuses: Status[]; unknown: string[] } {
  const lines = (text ?? "").split("\n").map((line) => line.trim()).filter(Boolean)
  if (!lines.length) return { statuses: all, unknown: [] }
  const statuses: Status[] = []
  const unknown: string[] = []
  for (const line of lines) {
    const found = all.find((s) => s.label.toLowerCase() === line.toLowerCase() || s.value === line)
    if (found) statuses.push(found)
    else unknown.push(line)
  }
  return { statuses, unknown }
}

export function contents(tracker: any): Contents {
  const show = tracker.data
  const fields = taskFields()
  const { statuses } = readStatuses(show.statuses, fields.statuses)
  const headingOf = new Map(statuses.map((s) => [s.value, s.label]))
  const filters: any[] = [{ field: "status", op: "includes", value: [...headingOf.keys()] }]
  if (show.initiative) filters.push({ field: "initiative", op: "eq", value: show.initiative })
  if (show.group) filters.push({ field: "group", op: "eq", value: show.group })
  if (show.priorities?.length) filters.push({ field: "priority", op: "includes", value: show.priorities })

  const tasks: Task[] = []
  let characters = 0
  let total = 0
  // The most recently changed come first, so a page that can't hold them
  // all leaves out the oldest.
  for (let page = 1; tasks.length < MOST_TASKS && characters < MOST_CHARACTERS; page++) {
    const found = records.find("task", { filters, page, pageSize: PAGE_SIZE, sortField: "updatedAt", sortDirection: "desc" })
    total = found.total
    for (const record of found.records) {
      const { data, references } = record
      const task: Task = { title: data.subject, heading: headingOf.get(data.status)! }
      if (show.layout === "roadmap" && data.dueDate) task.month = data.dueDate.slice(0, 7)
      if (show.showDueDate && data.dueDate) task.dueDate = data.dueDate
      if (show.showPriority && data.priority) task.priority = fields.priorities.get(data.priority) ?? data.priority
      if (show.showInitiative && references.initiative) task.initiative = references.initiative.label
      if (show.showGroup && references.group) task.group = references.group.label
      if (show.showOwner && record.ownerName) task.owner = record.ownerName
      if (show.showNotes && data.notes) task.notes = shorten(data.notes)
      characters += JSON.stringify(task).length
      if (characters >= MOST_CHARACTERS) break
      tasks.push(task)
    }
    if (page * PAGE_SIZE >= total) break
  }
  // Soonest due first, then those with no date. It sorts by what the page
  // shows, so the order never gives away a date the tracker leaves out.
  const due = (t: Task) => t.dueDate ?? t.month ?? "9999"
  tasks.sort((a, b) => (due(a) < due(b) ? -1 : due(a) > due(b) ? 1 : a.title.localeCompare(b.title)))
  return {
    title: show.title,
    introduction: show.introduction ?? "",
    layout: show.layout === "roadmap" ? "roadmap" : "board",
    headings: [...new Set(statuses.map((s) => s.label))],
    labels: fields.labels,
    tasks,
    more: tasks.length < total,
  }
}

function shorten(text: string): string {
  return text.length > MOST_NOTES ? text.slice(0, MOST_NOTES).trimEnd() + "…" : text
}

// The start of a web address, without a path. Only this computer's own
// address may skip https, for trying the plugin out.
export function readAddress(text: string): string | null {
  const match = /^(https:\/\/[a-z0-9.-]+(:\d+)?|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)(\/.*)?$/i.exec(text.trim())
  return match ? match[1].toLowerCase() : null
}
