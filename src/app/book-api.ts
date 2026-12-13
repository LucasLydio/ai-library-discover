import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { isPlatformServer } from '@angular/common';
import { inject, Injectable, makeStateKey, PLATFORM_ID, RESPONSE_INIT, TransferState } from '@angular/core';
import { ResolveFn } from '@angular/router';
import { catchError, map, of, tap, timeout } from 'rxjs';
import { API_ORIGIN, Result } from './event-api';

export interface Book {
  slug: string;
  title: string;
  author: string;
  description: string;
  isbn13: string | null;
  subjects: string[];
  language: string | null;
  publicationYear: number | null;
  coverUrl: string | null;
  sourceName: string;
  sourceUrl: string | null;
}
export interface BookCatalog { books: Book[]; total: number }

@Injectable({ providedIn: 'root' })
export class BookApi {
  private http = inject(HttpClient);
  private state = inject(TransferState);
  private origin = inject(API_ORIGIN);
  private server = isPlatformServer(inject(PLATFORM_ID));
  read<T>(path: string) {
    const key = makeStateKey<Result<T>>(`books:${path}`);
    if (this.state.hasKey(key)) {
      const cached = this.state.get(key, { error: 'unavailable' } as Result<T>);
      this.state.remove(key);
      return of(cached);
    }
    return this.http.get<T>(`${this.origin}${path}`).pipe(
      timeout(5000),
      map(value => ({ value }) as Result<T>),
      catchError((error: unknown) => of({ error: error instanceof HttpErrorResponse && error.status === 404 ? 'missing' : 'unavailable' } as Result<T>)),
      tap(result => { if (this.server) this.state.set(key, result); }),
    );
  }
}

export const booksResolver: ResolveFn<Result<BookCatalog>> = () => inject(BookApi).read<BookCatalog>('/api/books');
export const bookResolver: ResolveFn<Result<Book>> = route => {
  const response = inject(RESPONSE_INIT, { optional: true });
  return inject(BookApi).read<Book>(`/api/books/${encodeURIComponent(route.paramMap.get('slug') ?? '')}`).pipe(
    tap(result => { if (result.error && response) response.status = result.error === 'missing' ? 404 : 503; }),
  );
};
