import { EventItem } from './events';

export function rankEvents(events: EventItem[], query: string) {
  const terms = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])];
  return events.map(event => ({ event, matches: terms.filter(term => `${event.title} ${event.description} ${event.category} ${(event.topics ?? []).join(' ')} ${event.format ?? ''} ${event.level ?? ''} ${event.location}`.toLowerCase().includes(term)) })).filter(item => item.matches.length > 0).sort((a, b) => b.matches.length - a.matches.length).slice(0, 3);
}
