import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ReaderSessionStore, ReaderSession, Quota } from './reader-session';
import { DiscoveryQuotaComponent } from './discovery-quota';
import { RecommendationFeedbackComponent } from './recommendation-feedback';

interface SearchBook { slug: string; title: string; author: string; description: string; coverUrl: string | null; subjects: string[] }

@Component({ selector: 'app-book-search', imports: [FormsModule, RouterLink, DiscoveryQuotaComponent, RecommendationFeedbackComponent], styleUrl: './book-search.scss', templateUrl: './book-search.html' })
export class BookSearchComponent {
  private readonly http = inject(HttpClient);
  readonly reader = inject(ReaderSessionStore);
  readonly enabled = this.reader.enabled;
  readonly session = this.reader.session;
  readonly pending = this.reader.pending;
  readonly message = this.reader.message;
  readonly results = signal<SearchBook[]>([]);
  readonly searchId = signal<string|null>(null);
  readonly searchedFor = signal('');
  readonly searchedCoverage = signal<{ indexed: number; total: number } | null>(null);
  readonly retryAt = signal(0);
  readonly prompts = [
    { label: 'Start with Python', query: 'I want a beginner-friendly book about automating everyday tasks with Python' },
    { label: 'Understand AI', query: 'I want to understand deep learning with practical examples and mathematical explanations' },
    { label: 'Get better at Git', query: 'I want to learn Git branching and collaboration with a team' },
  ];
  query = ''; email = ''; password = '';
  constructor() { effect(() => { if (!this.session().authenticated) { this.results.set([]); this.searchId.set(null); this.retryAt.set(0); } }); }
  canSearch() {
    const quota = this.session().quota;
    return this.session().authenticated && !!quota && quota.remaining > 0 && quota.sharedAvailable;
  }
  choosePrompt(query: string, input: HTMLInputElement) { this.query = query; input.focus(); }
  private updateQuota(quota?: Quota) {
    if (quota) this.session.update(value => ({ ...value, quota }));
  }
  private error(error: HttpErrorResponse) {
    this.updateQuota(error.error?.quota);
    if (error.status === 401) { this.session.set({ authenticated: false }); this.results.set([]); }
    const messages: Record<number, string> = {
      400: 'Tell us a little more: use between 3 and 500 characters.',
      401: 'Sign in with your reader email and password to continue.',
      403: 'Your session needs a refresh. Reload the page and sign in again.',
      429: error.error?.code === 'daily_limit' ? 'Today’s discovery allowance is used up. Your next chapter can wait until the reset below.' : 'A little breathing room. Please wait a moment before trying again.',
    };
    this.message.set(messages[error.status] ?? 'We couldn’t finish that search. Browse the shelves or try again later.');
    if (error.status === 429 && error.error?.retryAfter) this.retryAt.set(Date.now() + error.error.retryAfter * 1000);
  }
  retryLabel() {
    return this.retryAt() ? new Date(this.retryAt()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '';
  }
  login() {
    if (this.pending()) return;
    this.pending.set(true); this.message.set('');
    const password = this.password; this.password = '';
    this.http.post<ReaderSession>('/api/reader/login', { email: this.email, password }).pipe(finalize(() => this.pending.set(false))).subscribe({
      next: session => { this.session.set(session); this.message.set('Welcome back. What will your next chapter be?'); },
      error: error => this.error(error),
    });
  }
  search() {
    if (this.pending() || !this.canSearch()) return;
    this.pending.set(true); this.results.set([]); this.searchId.set(null); this.message.set(''); this.retryAt.set(0);
    const query = this.query;
    this.http.post<{ books: SearchBook[]; searchId?:string|null; quota: Quota; status: string; coverage?: { indexed: number; total: number } }>('/api/reader/search', { query }, {
      headers: { 'x-csrf-token': this.session().csrfToken ?? '' },
    }).pipe(finalize(() => this.pending.set(false))).subscribe({
      next: response => {
        this.results.set(response.books); this.searchId.set(response.searchId??null); this.updateQuota(response.quota); this.searchedFor.set(query); this.searchedCoverage.set(response.coverage ?? null);
        this.message.set(response.books.length ? '' : response.status === 'no_match'
          ? 'We couldn’t find a close match for that request. Try another topic or explore the shelves below.'
          : 'The shelves are still being indexed. You can browse the catalog below.');
      },
      error: error => this.error(error),
    });
  }
}
