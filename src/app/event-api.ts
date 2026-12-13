import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { isPlatformServer } from '@angular/common';
import { inject, Injectable, InjectionToken, makeStateKey, PLATFORM_ID, RESPONSE_INIT, TransferState } from '@angular/core';
import { ResolveFn } from '@angular/router';
import { catchError, map, of, tap, timeout } from 'rxjs';
import { EventItem } from './events';

export const API_ORIGIN = new InjectionToken<string>('API_ORIGIN', { factory: () => '' });
export type Result<T> = { value: T; error?: never } | { value?: never; error: 'missing' | 'unavailable' };
@Injectable({ providedIn: 'root' })
export class EventApi {
  private http = inject(HttpClient); private state = inject(TransferState); private origin = inject(API_ORIGIN); private server = isPlatformServer(inject(PLATFORM_ID));
  read<T>(path: string) {
    const key = makeStateKey<Result<T>>(`events:${path}`);
    if (this.state.hasKey(key)) { const cached = this.state.get(key, { error: 'unavailable' } as Result<T>); this.state.remove(key); return of(cached); }
    return this.http.get<T>(`${this.origin}${path}`).pipe(timeout(5000), map(value => ({ value }) as Result<T>), catchError((error: unknown) => of({ error: error instanceof HttpErrorResponse && error.status === 404 ? 'missing' : 'unavailable' } as Result<T>)), tap(result => { if (this.server) this.state.set(key, result); }));
  }
  register(slug: string, name: string, email: string) { return this.http.post<{status: 'confirmed' | 'waitlisted'}>(`/api/events/${encodeURIComponent(slug)}/registrations`, { name, email }).pipe(timeout(10000)); }
}
export const eventsResolver: ResolveFn<Result<EventItem[]>> = () => { const api = inject(EventApi); const response = inject(RESPONSE_INIT, { optional: true }); return api.read<EventItem[]>('/api/events').pipe(tap(result => { if (result.error && response) response.status = 503; })); };
export const eventResolver: ResolveFn<Result<EventItem>> = route => { const api = inject(EventApi); const response = inject(RESPONSE_INIT, { optional: true }); return api.read<EventItem>(`/api/events/${encodeURIComponent(route.paramMap.get('slug') ?? '')}`).pipe(tap(result => { if (result.error && response) response.status = result.error === 'missing' ? 404 : 503; })); };
