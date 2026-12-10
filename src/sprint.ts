import { addDays, parseYmd, ymd } from './format'
import type { Sprint, TimeEntry, Vacation } from '../shared/types'

/** Sprint start and end as sortable 'YYYY-MM-DDTHH:MM' strings (end is exclusive). */
export const sprintStart = (s: Sprint) => `${s.start}T${s.startTime || '00:00'}`
export const sprintEnd = (s: Sprint) => `${s.end}T${s.endTime || '24:00'}`

/** Local 'YYYY-MM-DDTHH:MM' for a moment. */
export function stamp(d = new Date()): string {
  return `${ymd(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/**
 * Whether an entry counts towards a sprint. An entry with a start time counts when it starts within the sprint.
 * An entry without a start time only counts when its whole day lies inside the sprint, so not on a day where a
 * sprint starts or ends at a set time (a switch day), because then it is unclear which sprint it belongs to.
 */
export function entryInSprint(e: Pick<TimeEntry, 'date' | 'start'>, s: Sprint): boolean {
  if (e.start) {
    const t = `${e.date}T${e.start}`
    return t >= sprintStart(s) && t < sprintEnd(s)
  }
  return `${e.date}T00:00` >= sprintStart(s) && `${e.date}T24:00` <= sprintEnd(s)
}

export function currentSprint(sprints: Sprint[], now = stamp()): Sprint | null {
  return sprints.find((s) => sprintStart(s) <= now && now < sprintEnd(s)) ?? null
}

export function nextSprint(sprints: Sprint[], now = stamp()): Sprint | null {
  return [...sprints].filter((s) => sprintStart(s) > now).sort((a, b) => sprintStart(a).localeCompare(sprintStart(b)))[0] ?? null
}

export const onVacation = (day: string, vacations: Vacation[] = []) => vacations.some((v) => v.start <= day && day <= v.end)

const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6

/** Monday to Friday between two dates, both inclusive, leaving out days off. */
export function workdays(from: string, to: string, vacations: Vacation[] = []): number {
  if (to < from) return 0
  let n = 0
  for (let d = parseYmd(from); ymd(d) <= to; d = addDays(d, 1)) if (!isWeekend(d) && !onVacation(ymd(d), vacations)) n++
  return n
}

/** Weekdays (Monday to Friday) between two dates, both inclusive, that fall in a vacation. */
export function vacationDays(from: string, to: string, vacations: Vacation[] = []): number {
  if (to < from) return 0
  let n = 0
  for (let d = parseYmd(from); ymd(d) <= to; d = addDays(d, 1)) if (!isWeekend(d) && onVacation(ymd(d), vacations)) n++
  return n
}

export interface SprintProgress {
  loggedMinutes: number
  targetMinutes: number
  /** Minutes you would have logged by the end of today at an even pace over the workdays. */
  expectedMinutes: number
  remainingMinutes: number
  workdaysTotal: number
  workdaysLeft: number
  /** Minutes per remaining workday (today included) to reach the target. */
  perDayMinutes: number
  /** Weekdays in the sprint that are vacation days and so not counted. */
  vacationDays: number
  /** Whether today is a vacation day. */
  onVacationToday: boolean
  status: 'klaar' | 'voor' | 'op-schema' | 'achter'
}

export function sprintProgress(sprint: Sprint, entries: TimeEntry[], targetHours: number, today = ymd(new Date()), vacations: Vacation[] = []): SprintProgress {
  const targetMinutes = targetHours * 60
  const loggedMinutes = entries
    .filter((e) => entryInSprint(e, sprint))
    .reduce((s, e) => s + e.durationMinutes, 0)
  const workdaysTotal = Math.max(1, workdays(sprint.start, sprint.end, vacations))
  const elapsed = workdays(sprint.start, today < sprint.end ? today : sprint.end, vacations)
  const expectedMinutes = Math.round((targetMinutes * elapsed) / workdaysTotal)
  const remainingMinutes = Math.max(0, targetMinutes - loggedMinutes)
  const workdaysLeft = workdays(today > sprint.start ? today : sprint.start, sprint.end, vacations)
  const perDayMinutes = workdaysLeft ? Math.ceil(remainingMinutes / workdaysLeft) : remainingMinutes
  const diff = loggedMinutes - expectedMinutes
  const status = remainingMinutes === 0 ? 'klaar' : diff >= 60 ? 'voor' : diff <= -60 ? 'achter' : 'op-schema'
  return {
    loggedMinutes, targetMinutes, expectedMinutes, remainingMinutes, workdaysTotal, workdaysLeft, perDayMinutes,
    vacationDays: vacationDays(sprint.start, sprint.end, vacations),
    onVacationToday: onVacation(today, vacations),
    status,
  }
}
