import { Component, HostListener, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { ReaderSessionStore } from './reader-session';
@Component({ selector: 'app-root', imports: [RouterLink, RouterOutlet], styleUrl: './app.scss', template: `
<header><div class="shell header">
  <a class="brand" routerLink="/"><span class="brand-mark">◈</span> LIBRARY <span>BOOK DISCOVERY</span></a>
  <nav aria-label="Main navigation"><a routerLink="/">Home</a>
    @if (reader.session().isAdmin) { <a routerLink="/admin/books">Import books</a> }
    @if (reader.session().authenticated) {
      <span class="header-reader" [title]="reader.session().email ?? ''"><span class="reader-avatar" aria-hidden="true">{{ reader.session().email?.slice(0,1)?.toUpperCase() }}</span><span>{{ reader.session().email }}</span></span>
      <button class="header-signout" type="button" (click)="reader.logout()" [disabled]="reader.pending()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M10 4H5v16h5M9 12h12m-5-5 5 5-5 5"/></svg> Sign out
      </button>
    }
  </nav>
</div></header>
<main class="shell"><router-outlet /></main>
<footer><div class="shell footer"><span>LIBRARY / DISCOVERY</span><span>Built around real books</span></div></footer>
` })
export class App {
  readonly reader = inject(ReaderSessionStore);
  @HostListener('window:focus') refreshReader() { this.reader.refresh(); }
}
