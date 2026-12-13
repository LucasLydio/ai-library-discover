import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EventItem } from './events';

@Component({ selector: 'app-organizer', imports: [FormsModule, RouterLink], template: `
<section class="detail"><p class="eyebrow">ORGANIZER</p><h1>Manage an event.</h1><p class="lead">Create an event or load an existing one by its URL slug.</p>
<label for="token">Organizer access token<input id="token" type="password" [(ngModel)]="token" autocomplete="off"></label>
<label for="load">Existing event slug<input id="load" [(ngModel)]="loadSlug"></label><button type="button" (click)="load()">Load event</button>
<form #form="ngForm" (ngSubmit)="save()">
<label>URL slug<input name="slug" [(ngModel)]="item.slug" [readonly]="editing()" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="80"></label>
<label>Title<input name="title" [(ngModel)]="item.title" required maxlength="200"></label>
<label>Description<textarea name="description" [(ngModel)]="item.description" required maxlength="2000"></textarea></label>
<label>Details<textarea name="details" [(ngModel)]="item.details" required maxlength="2000"></textarea></label><button type="button" [disabled]="!token || item.description.length < 10 || pending()" (click)="suggest()">Suggest category, level and topics</button><p>Suggestions are editable; review them before saving.</p>
<label>Date<input name="date" type="date" [(ngModel)]="item.date" required></label>
<label>Location<input name="location" [(ngModel)]="item.location" required maxlength="200"></label>
<label>Category<input name="category" [(ngModel)]="item.category" required maxlength="100"></label>
<label>Topics (comma separated)<input name="topics" [(ngModel)]="topics"></label>
<label>Format<select name="format" [(ngModel)]="item.format"><option>Online</option><option>In person</option><option>Hybrid</option></select></label>
<label>Level<select name="level" [(ngModel)]="item.level"><option>All levels</option><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></label>
<label>Status<select name="status" [(ngModel)]="item.status"><option>Open</option><option>Closed</option></select></label>
<label>Capacity<input name="capacity" type="number" min="1" max="100000" [(ngModel)]="item.capacity" required></label>
<button type="submit" [disabled]="form.invalid || !token || pending()">{{ editing() ? 'Save changes' : 'Create event' }}</button>
<button type="button" (click)="reset()">New event</button></form><p role="status">{{ message() }}</p><a routerLink="/">← Back to events</a></section>` })
export class OrganizerComponent {
  private http = inject(HttpClient); token = ''; loadSlug = ''; topics = ''; readonly editing = signal(false); readonly pending = signal(false); readonly message = signal('');
  item = this.blank();
  private blank() { return { slug: '', title: '', description: '', details: '', date: '', location: '', category: '', status: 'Open', format: 'In person', level: 'All levels', capacity: 30 }; }
  reset() { this.item = this.blank(); this.topics = ''; this.editing.set(false); this.message.set(''); }
  load() { this.http.get<EventItem>(`/api/events/${encodeURIComponent(this.loadSlug)}`).subscribe({ next: event => { this.item = { slug: event.slug, title: event.title, description: event.description, details: event.details, date: event.date, location: event.location, category: event.category, status: event.status, format: event.format ?? 'In person', level: event.level ?? 'All levels', capacity: event.capacity ?? 30 }; this.topics = (event.topics ?? []).join(', '); this.editing.set(true); this.message.set('Event loaded.'); }, error: () => this.message.set('Could not load that event.') }); }
  suggest() { this.pending.set(true); this.http.post<{category: string; level: string; topics: string[]; source: string}>('/api/organizer/classify', { description: this.item.description }, { headers: new HttpHeaders({ 'x-organizer-token': this.token }) }).subscribe({ next: result => { this.pending.set(false); this.item.category = result.category; this.item.level = result.level; this.topics = result.topics.join(', '); this.message.set(`Suggestions generated using ${result.source}; review before saving.`); }, error: e => { this.pending.set(false); this.message.set(e.status === 401 ? 'Invalid organizer token.' : 'Could not suggest categories.'); } }); }
  save() { if (this.pending()) return; this.pending.set(true); const body = { ...this.item, topics: this.topics.split(',').map(topic => topic.trim()).filter(Boolean) }; const options = { headers: new HttpHeaders({ 'x-organizer-token': this.token }) }; const request = this.editing() ? this.http.put(`/api/organizer/events/${encodeURIComponent(this.item.slug)}`, body, options) : this.http.post('/api/organizer/events', body, options); request.subscribe({ next: () => { this.pending.set(false); this.editing.set(true); this.message.set('Event saved.'); }, error: e => { this.pending.set(false); this.message.set(e.status === 401 ? 'Invalid organizer token.' : e.status === 400 ? 'Check the event fields.' : e.status === 409 ? 'The slug already exists or the capacity is too low.' : 'Could not save the event.'); } }); }
}
