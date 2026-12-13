import { describe, expect, it } from 'vitest';
import { rankEvents } from './ranking';
import { EventItem } from './events';

const events: EventItem[] = [
  { slug:'one', title:'Angular workshop', description:'Learn Angular', date:'2099-01-01', dateLabel:'', location:'Online', category:'Workshop', details:'', status:'Open', topics:['performance'] },
  { slug:'two', title:'Design meetup', description:'Design systems', date:'2099-01-02', dateLabel:'', location:'Curitiba', category:'Meetup', details:'', status:'Open', topics:['design'] },
];
describe('keyword recommendations', () => {
  it('ranks events by distinct case-insensitive matched terms', () => { const result = rankEvents(events, 'ANGULAR performance angular'); expect(result).toHaveLength(1); expect(result[0].event.slug).toBe('one'); expect(result[0].matches).toEqual(['angular', 'performance']); });
  it('returns no results when no terms match', () => expect(rankEvents(events, 'photography')).toEqual([]));
});
