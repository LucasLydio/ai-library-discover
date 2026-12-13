import { Component, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Book, BookCatalog } from './book-api';
import { Result } from './event-api';
import { BookSearchComponent } from './book-search';

@Component({ selector: 'app-book-home', imports: [RouterLink, BookSearchComponent], styles: ['.book-home{display:block;padding:24px 0 0;min-height:0;border-bottom:0}.book-section{padding-top:48px}'], template: `
  <section class="book-home"><app-book-search />
    @if (result.error) {<div class="book-empty" role="status"><strong>Catalog temporarily unavailable.</strong><p>Please try again later. No books or recommendations are being invented.</p></div>}
  @else if (result.value; as catalog) {
    @if (!catalog.books.length) {<div class="book-empty" role="status"><strong>The catalog is being prepared.</strong><p>Books will appear here after a librarian imports them. No sample books are shown as real results.</p></div>}
  }

  </section>
  @if (result.value; as catalog) {@if (catalog.books.length) {<section id="shelves" class="book-section"><div class="section-heading"><div><p class="eyebrow">FROM THE CATALOG</p><h2>Explore the shelves<span class="heading-period">.</span></h2></div><p>{{ catalog.total }} {{ catalog.total === 1 ? 'book' : 'books' }} in the library</p></div><div class="book-grid">@for (book of catalog.books; track book.slug) {<article class="book-card"><a [routerLink]="['/books', book.slug]" class="book-cover">@if (book.coverUrl) {<img [src]="book.coverUrl" [alt]="'Cover of ' + book.title" loading="lazy" referrerpolicy="no-referrer" (error)="book.coverUrl = null">} @else {<span aria-hidden="true">✦</span>}</a><div><p class="book-card-author">{{ book.author }}</p><h3><a [routerLink]="['/books', book.slug]">{{ book.title }}</a></h3><p>{{ book.description }}</p></div></article>}</div></section>}}
` })
export class BookHomeComponent {
  readonly result = inject(ActivatedRoute).snapshot.data['result'] as Result<BookCatalog>;
  constructor() {
    inject(Title).setTitle('Book discovery | Library');
    const meta = inject(Meta);
    meta.updateTag({ name: 'description', content: 'Explore books from a librarian-managed catalog.' });
    meta.updateTag({ property: 'og:title', content: 'Book discovery | Library' });
    meta.updateTag({ property: 'og:description', content: 'Explore books from a librarian-managed catalog.' });
  }
}

@Component({ selector: 'app-book-detail', imports: [RouterLink], template: `
  <section class="book-detail"><a class="back" routerLink="/">← All books</a>
  @if (book; as item) {<div class="book-detail-layout"><div class="book-detail-cover">@if (item.coverUrl) {<img [src]="item.coverUrl" [alt]="'Cover of ' + item.title" referrerpolicy="no-referrer" (error)="item.coverUrl = null">} @else {<span aria-hidden="true">✦</span>}</div><div><p class="eyebrow">{{ item.subjects.join(' / ') || 'FROM THE CATALOG' }}</p><h1>{{ item.title }}</h1><p class="lead">by {{ item.author }}</p><p class="book-description">{{ item.description }}</p><dl class="book-facts"><div><dt>CATALOG SOURCE</dt><dd>{{ item.sourceName }}</dd></div>@if (item.publicationYear) {<div><dt>YEAR</dt><dd>{{ item.publicationYear }}</dd></div>}@if (item.language) {<div><dt>LANGUAGE</dt><dd>{{ item.language }}</dd></div>}@if (item.isbn13) {<div><dt>ISBN-13</dt><dd>{{ item.isbn13 }}</dd></div>}</dl>@if (item.sourceUrl) {<a class="action" [href]="item.sourceUrl" target="_blank" rel="noopener noreferrer">View source ↗</a>}</div></div>}
  @else if (result.error === 'missing') {<h1>We couldn't find that book.</h1><p>The catalog entry may have changed.</p>}
  @else {<h1>Book temporarily unavailable.</h1><p>Please try again later.</p>}
  </section>
` })
export class BookDetailComponent {
  readonly result = inject(ActivatedRoute).snapshot.data['result'] as Result<Book>;
  readonly book = this.result.value;
  constructor() {
    const title = inject(Title), meta = inject(Meta);
    title.setTitle(this.book ? `${this.book.title} by ${this.book.author} | Library` : this.result.error === 'missing' ? 'Book not found | Library' : 'Book unavailable | Library');
    meta.updateTag({ name: 'description', content: this.book?.description.slice(0, 160) ?? 'Browse books from the library catalog.' });
  }
}
