import { Routes } from '@angular/router';
import { EventsComponent, EventDetailComponent, NotFoundComponent } from './pages';
import { eventResolver, eventsResolver } from './event-api';
import { OrganizerComponent } from './organizer';
import { BookHomeComponent, BookDetailComponent } from './book-home';
import { bookResolver, booksResolver } from './book-api';
export const routes: Routes = [{ path: '', component: BookHomeComponent, resolve: { result: booksResolver } }, { path: 'admin/books', loadComponent: () => import('./catalog-admin').then(m => m.CatalogAdminComponent) }, { path: 'books/:slug', component: BookDetailComponent, resolve: { result: bookResolver } }, { path: 'legacy/events', component: EventsComponent, resolve: { result: eventsResolver } }, { path: 'legacy/organizer', component: OrganizerComponent }, { path: 'legacy/events/:slug', component: EventDetailComponent, resolve: { result: eventResolver }, runGuardsAndResolvers: 'paramsChange' }, { path: '**', component: NotFoundComponent }];
