import { Component, input } from '@angular/core';
import { Quota } from './reader-session';

@Component({ selector: 'app-discovery-quota', templateUrl: './discovery-quota.html', styleUrl: './discovery-quota.scss' })
export class DiscoveryQuotaComponent {
  readonly quota = input.required<Quota>();
  resetLabel() {
    return new Date(this.quota().resetsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  }
}
