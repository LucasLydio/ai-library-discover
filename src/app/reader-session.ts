import { afterNextRender, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { finalize } from 'rxjs';

export interface Quota { used: number; limit: number; remaining: number; resetsAt: string; sharedAvailable: boolean }
export interface ReaderSession { enabled?: boolean; authenticated: boolean; isAdmin?: boolean; email?: string; csrfToken?: string; quota?: Quota }

@Injectable({ providedIn: 'root' })
export class ReaderSessionStore {
  private readonly http = inject(HttpClient);
  readonly enabled = signal(false);
  readonly session = signal<ReaderSession>({ authenticated: false });
  readonly pending = signal(false);
  readonly message = signal('');
  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      this.refresh();
      const timer = setInterval(() => this.refresh(), 60000);
      destroy.onDestroy(() => clearInterval(timer));
    });
  }
  refresh() {
    if (this.pending()) return;
    this.http.get<ReaderSession>('/api/reader/session', { transferCache: false }).subscribe({
      next: value => { this.enabled.set(!!value.enabled); this.session.set(value); },
      error: () => this.message.set('Discovery is temporarily unavailable. You can still browse the catalog.'),
    });
  }
  logout() {
    if (this.pending()) return;
    this.pending.set(true);
    this.http.post('/api/reader/logout', {}, { headers: { 'x-csrf-token': this.session().csrfToken ?? '' } })
      .pipe(finalize(() => this.pending.set(false))).subscribe({
        next: () => { this.session.set({ authenticated: false }); this.message.set('You’re signed out. The shelves are still yours to explore.'); },
        error: () => this.message.set('We couldn’t sign you out. Please try again.'),
      });
  }
}
