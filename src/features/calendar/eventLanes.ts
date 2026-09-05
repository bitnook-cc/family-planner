export interface TimelineItem { id: string; start: string; end: string }

export function clockMinutes(value: string) {
  const match = value.match(/^(\d{1,2}):(\d{2})\s+(am|pm)$/i);
  if (!match) return 0;
  return (Number(match[1]) % 12 + (match[3].toLowerCase() === "pm" ? 12 : 0)) * 60 + Number(match[2]);
}

export function eventLanes(events: TimelineItem[]) {
  const positioned = events.map((event) => {
    const start = clockMinutes(event.start);
    const end = clockMinutes(event.end) || 1440;
    return { id: event.id, start, end: Math.max(start + 30, end), lane: 0 };
  }).sort((a, b) => a.start - b.start || b.end - a.end || a.id.localeCompare(b.id));
  const result = new Map<string, { lane: number; count: number }>();
  let group: typeof positioned = [];
  let groupEnd = 0;
  let ends: number[] = [];
  const finish = () => group.forEach((item) => result.set(item.id, { lane: item.lane, count: ends.length }));
  for (const item of positioned) {
    if (item.start >= groupEnd) { finish(); group = []; ends = []; }
    let lane = ends.findIndex((end) => end <= item.start);
    if (lane === -1) lane = ends.length;
    item.lane = lane;
    ends[lane] = item.end;
    group.push(item);
    groupEnd = Math.max(...ends);
  }
  finish();
  return result;
}
