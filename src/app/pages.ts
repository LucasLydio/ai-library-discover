import { Component, inject, RESPONSE_INIT, signal } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { EventItem } from './events';
import { EventApi, Result } from './event-api';
import { RecommendationsComponent } from './recommendations';

function setMetadata(title: string, description: string): void {
  inject(Title).setTitle(`${title} | Gather`);
  const meta = inject(Meta);
  meta.updateTag({ name: 'description', content: description });
  meta.updateTag({ property: 'og:title', content: `${title} | Gather` });
  meta.updateTag({ property: 'og:description', content: description });
  meta.updateTag({ property: 'og:type', content: 'website' });
}
@Component({ selector: 'app-events', imports: [RouterLink, RecommendationsComponent], template: `
  <section class="intro"><div class="intro-content"><p class="eyebrow"><span class="eyebrow-dot"></span> A LITTLE CURIOSITY GOES A LONG WAY</p><h1>Find your next<br><em>great gathering.</em></h1><p class="lead">Good things happen when curious people get together. Find an event that feels like you.</p><app-recommendations /></div><div class="intro-art" aria-hidden="true"><div class="art-orbit art-orbit-one"></div><div class="art-orbit art-orbit-two"></div><div class="art-core"><span>GOOD IDEAS<br>GROW HERE</span><strong>✳</strong></div><span class="art-note">MAKE SPACE<br>FOR NEW IDEAS ↗</span><span class="art-index">G / 01</span></div></section>
  <section id="events" class="events-section"><div class="section-heading"><div><p class="eyebrow">A LITTLE SOMETHING FOR EVERYONE</p><h2>Explore the gatherings<span class="heading-period">.</span></h2></div><p>Find a little inspiration for your calendar.</p></div>
  @if (!result.error) {<p class="results-count">{{ result.value.length }} {{ result.value.length === 1 ? 'event' : 'events' }} to explore</p>}
  @if (result.error) {<p class="notice" role="alert">Events are temporarily unavailable. Please try again later.</p>} @else {<div class="event-list">@for (event of result.value; track event.slug; let index = $index) {<article class="event-row"><div class="event-cover" [class.cover-two]="index % 3 === 1" [class.cover-three]="index % 3 === 2"><span class="cover-category">{{ event.category }}</span><span class="cover-shape" aria-hidden="true">{{ index % 3 === 1 ? '✳' : index % 3 === 2 ? '◒' : '✺' }}</span><span class="cover-index">GATHER / 0{{ index + 1 }}</span></div><div class="event-body"><div class="event-date"><time [attr.datetime]="event.date">{{ event.dateLabel }}</time><span>{{ event.format }}</span></div><h3><a [routerLink]="['/legacy/events', event.slug]">{{ event.title }}</a></h3><p>{{ event.description }}</p><div class="event-bottom"><span class="byline">{{ event.location }}</span><a class="arrow" [routerLink]="['/legacy/events', event.slug]" [attr.aria-label]="'View ' + event.title">↗</a></div></div></article>} @empty {<p class="notice">There are no events to show right now.</p>}</div>}</section>` })
export class EventsComponent {
  readonly result = inject(ActivatedRoute).snapshot.data['result'] as Result<EventItem[]>;
  constructor() { setMetadata('Discover events', 'Discover workshops, conversations, and communities worth showing up for.'); }
}
@Component({ selector: 'app-event-detail', imports: [RouterLink, FormsModule], template: `
  @if (event; as item) {<section class="detail"><a class="back" routerLink="/legacy/events">← All events</a><p class="eyebrow">{{ item.category }} / {{ item.status }}</p><h1>{{ item.title }}</h1><p class="lead">{{ item.description }}</p><div class="event-facts"><div><span>DATE</span><time [attr.datetime]="item.date">{{ item.dateLabel }}</time></div><div><span>LOCATION</span><strong>{{ item.location }}</strong></div><div><span>REGISTRATION</span><strong>{{ item.status }}</strong></div><div><span>FORMAT</span><strong>{{ item.format }}</strong></div><div><span>LEVEL</span><strong>{{ item.level }}</strong></div><div><span>TOPICS</span><strong>{{ item.topics?.join(', ') || 'Not specified' }}</strong></div></div><h2>About this event</h2><p>{{ item.details }}</p>@if (item.status === 'Open') {<div class="registration"><h2>Register your interest</h2><p>Leave your details to register for this event.</p><form #form="ngForm" (ngSubmit)="submit()"><label for="name">Name<input id="name" name="name" [(ngModel)]="name" required maxlength="100" autocomplete="name"></label><label for="email">Email<input id="email" name="email" type="email" [(ngModel)]="email" required email maxlength="254" autocomplete="email"></label><button type="submit" [disabled]="form.invalid || pending()">{{ pending() ? 'Sending…' : 'Register interest' }}</button></form><p role="status">{{ message() }}</p></div>} @else {<div class="notice">Registration for this event is closed.</div>}</section>} @else if (result.error === 'unavailable') {<section class="detail"><h1>Event temporarily unavailable.</h1><p>Please try again later.</p><a class="action" routerLink="/legacy/events">Browse events →</a></section>} @else {<section class="detail"><p class="eyebrow">404 / EVENT NOT FOUND</p><h1>We couldn't find that event.</h1><p class="lead">The link may be incorrect or the event may no longer be available.</p><a class="action" routerLink="/legacy/events">Browse events →</a></section>}` })
export class EventDetailComponent {
  readonly result = inject(ActivatedRoute).snapshot.data['result'] as Result<EventItem>;
  readonly event = this.result.value; private api = inject(EventApi);
  name = ''; email = ''; readonly pending = signal(false); readonly message = signal('');
  constructor() { if (this.event) setMetadata(this.event.title, this.event.description); else setMetadata(this.result.error === 'missing' ? 'Event not found' : 'Event unavailable', 'The requested event could not be loaded.'); }
  submit() { if (!this.event || this.pending()) return; this.pending.set(true); this.message.set(''); this.api.register(this.event.slug, this.name, this.email).subscribe({ next: result => { this.pending.set(false); this.message.set(result.status === 'waitlisted' ? 'This event is full. You are on the waiting list.' : 'Your interest has been registered.'); this.name = ''; this.email = ''; }, error: (error: unknown) => { this.pending.set(false); this.message.set(error instanceof HttpErrorResponse && error.status === 409 ? 'This email is already registered or registration is closed.' : error instanceof HttpErrorResponse && error.status === 400 ? 'Please check your name and email.' : 'Registration is temporarily unavailable. Please try again later.'); } }); }
}
@Component({ selector: 'app-not-found', imports: [RouterLink], template: `<section class="detail"><p class="eyebrow">404 / PAGE NOT FOUND</p><h1>We couldn't find that page.</h1><a class="action" routerLink="/">Back to book discovery →</a></section>` })
export class NotFoundComponent { constructor() { const response = inject(RESPONSE_INIT, { optional: true }); if (response) response.status = 404; setMetadata('Page not found', 'The requested page could not be found.'); } }
