import {Component,DestroyRef,inject,input,signal} from '@angular/core';
import {HttpClient,HttpErrorResponse} from '@angular/common/http';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {finalize} from 'rxjs';
import {ReaderSessionStore} from './reader-session';

type Verdict='helpful'|'not_fit';
@Component({selector:'app-recommendation-feedback',styleUrl:'./recommendation-feedback.scss',template:`
  <div class="feedback" role="group" [attr.aria-label]="'Rate recommendation: ' + bookTitle()">
    <span>Was this a good fit?</span>
    <div class="feedback-options">
      <button type="button" [class.is-selected]="selected()==='helpful'" [attr.aria-pressed]="selected()==='helpful'" [disabled]="pending()" (click)="rate('helpful')">Helpful</button>
      <button type="button" [class.is-selected]="selected()==='not_fit'" [attr.aria-pressed]="selected()==='not_fit'" [disabled]="pending()" (click)="rate('not_fit')">Not a fit</button>
    </div>
    <p role="status" aria-live="polite">{{ message() }}</p>
  </div>
`})
export class RecommendationFeedbackComponent {
  readonly searchId=input.required<string>();
  readonly bookSlug=input.required<string>();
  readonly bookTitle=input.required<string>();
  private readonly http=inject(HttpClient);
  private readonly reader=inject(ReaderSessionStore);
  private readonly destroy=inject(DestroyRef);
  readonly selected=signal<Verdict|null>(null);
  readonly pending=signal(false);
  readonly message=signal('');
  rate(verdict:Verdict) {
    if(this.pending()||this.selected()===verdict) return;
    if(!this.reader.session().authenticated) {this.message.set('Sign in to share feedback.');return;}
    this.pending.set(true);this.message.set('Saving…');
    this.http.post<{saved:boolean;verdict:Verdict}>('/api/reader/feedback',{
      searchId:this.searchId(),bookSlug:this.bookSlug(),verdict,
    },{headers:{'x-csrf-token':this.reader.session().csrfToken??''}})
      .pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.pending.set(false))).subscribe({
        next:response=>{this.selected.set(response.verdict);this.message.set('Thanks—your feedback is saved.');},
        error:(error:HttpErrorResponse)=>{
          if(error.status===401) this.reader.session.set({authenticated:false});
          this.message.set(error.status===429?'Please wait a moment before updating feedback.':error.status===404?'This recommendation is no longer available for feedback.':'We couldn’t save your feedback. Please try again.');
        },
      });
  }
}
