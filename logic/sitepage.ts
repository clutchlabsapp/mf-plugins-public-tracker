// The tracker as a page MissionFlow itself serves, at /tracker?tracker=<id>
// unless an administrator moves it. MissionFlow draws it on the server each
// time someone opens it, so it needs no script and shows the tasks as they
// are now. It shows just what the downloadable page does: contents() decides.
import { records } from "mission-flow"
import { contents, Labels, Task, TRACKER } from "./tracker"

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
  "November", "December"]

// A date with no time is the same day everywhere, so it's read as written.
function monthName(month: string): string {
  const [year, number] = month.split("-")
  return `${MONTHS[Number(number) - 1]} ${year}`
}

function dayName(date: string): string {
  const [year, month, day] = date.split("-")
  return `${MONTHS[Number(month) - 1].slice(0, 3)} ${Number(day)}, ${year}`
}

// A tracker that isn't published answers just as one that doesn't exist, so
// nobody can tell which it is.
const missing = {
  title: "Not available",
  status: 404,
  parts: [{ type: "text", text: "This page isn't available right now." }],
}

export function trackerPage(request: any) {
  const id = request.query.tracker ?? ""
  const found = ID.test(id) ? records.find(TRACKER, { filters: [{ field: "id", op: "eq", value: id }], pageSize: 1 }).records : []
  if (!found.length || found[0].data.published !== true) return missing

  const tracker = contents(found[0])
  const parts: any[] = [{ type: "heading", text: tracker.title, level: 1 }]
  if (tracker.introduction) parts.push({ type: "text", text: tracker.introduction })
  if (!tracker.tasks.length) {
    parts.push({ type: "text", text: "There's nothing to show yet. Please check back soon." })
  } else if (tracker.layout === "roadmap") {
    const months = [...new Set(tracker.tasks.map((t) => t.month ?? ""))].sort((a, b) => (a || "9999").localeCompare(b || "9999"))
    for (const month of months) {
      parts.push(section(month ? monthName(month) : "No date yet", tracker.tasks.filter((t) => (t.month ?? "") === month), true, tracker.labels))
    }
  } else {
    parts.push({ type: "row", children: tracker.headings.map((heading) =>
      section(heading, tracker.tasks.filter((t) => t.heading === heading), false, tracker.labels)) })
  }
  if (tracker.more) parts.push({ type: "text", text: "Only the most recent work is shown here." })
  return { title: tracker.title, description: tracker.introduction.slice(0, 300), parts }
}

// A column of the board, or a month of the roadmap: a card holding a card
// for each task.
function section(heading: string, tasks: Task[], withStatus: boolean, labels: Labels) {
  return {
    type: "card",
    title: `${heading} (${tasks.length})`,
    children: tasks.length ? tasks.map((t) => card(t, withStatus, labels)) : [{ type: "text", text: "Nothing here right now." }],
  }
}

function card(task: Task, withStatus: boolean, labels: Labels) {
  const details = [
    [labels.status, withStatus ? task.heading : undefined],
    [labels.dueDate, task.dueDate && dayName(task.dueDate)],
    [labels.priority, task.priority],
    [labels.initiative, task.initiative],
    [labels.group, task.group],
    [labels.owner, task.owner],
  ].filter(([, value]) => value).map(([name, value]) => `${name}: ${value}`)
  const children: any[] = []
  if (details.length) children.push({ type: "text", text: details.join(" · ") })
  if (task.notes) children.push({ type: "text", text: task.notes })
  return { type: "card", title: task.title, children }
}
