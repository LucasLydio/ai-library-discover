import { afterNextRender, Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ReaderSession, ReaderSessionStore } from './reader-session';

interface Preview {total:number; duplicates:number; records:{title:string;author:string;duplicate:boolean}[]}
interface ImportJob {id:string;source:string;state:string;inserted:number;skipped:number;ready:number;failed:number;attempts:number;errorCode:string|null}

@Component({selector:'app-catalog-admin',imports:[FormsModule,RouterLink],styleUrl:'./catalog-admin.scss',templateUrl:'./catalog-admin.html'})
export class CatalogAdminComponent {
  readonly reader=inject(ReaderSessionStore);
  private readonly http=inject(HttpClient);
  readonly pending=signal(false);
  readonly message=signal('');
  readonly preview=signal<Preview|null>(null);
  readonly jobs=signal<ImportJob[]>([]);
  email=''; password=''; source='';
  private csv='';
  private requestKey='';
  private approvedSource='';
  private approvedCsv='';
  constructor() {
    const destroy=inject(DestroyRef);
    effect(()=>{if(!this.reader.session().isAdmin){this.jobs.set([]);this.preview.set(null);}});
    afterNextRender(()=>{
      this.loadJobs();
      const timer=setInterval(()=>this.loadJobs(),5000);
      destroy.onDestroy(()=>clearInterval(timer));
    });
  }
  private headers(){return {'x-csrf-token':this.reader.session().csrfToken??''};}
  private error(error:HttpErrorResponse){
    if(error.status===401||error.status===403) this.reader.refresh();
    this.message.set(error.status===429 ? 'Too many requests or the queue is full. Wait a minute and try again.' :
      [400,409,413].includes(error.status) ? error.error?.error??'Check your upload.' : 'The request could not be completed. Refresh your session or try again later.');
  }
  login(){
    if(this.pending())return;
    this.pending.set(true);this.message.set('');
    const password=this.password;this.password='';
    this.http.post<ReaderSession>('/api/reader/login',{email:this.email,password}).pipe(finalize(()=>this.pending.set(false))).subscribe({
      next:session=>{this.reader.session.set(session);this.reader.enabled.set(true);this.loadJobs();},
      error:()=>this.message.set('Sign-in failed. Check your credentials or try again later.'),
    });
  }
  async chooseFile(event:Event){
    this.preview.set(null);this.csv='';this.requestKey='';
    const file=(event.target as HTMLInputElement).files?.[0];
    if(!file)return;
    if(file.size>1024*1024){this.message.set('Choose a CSV no larger than 1 MB.');return;}
    this.pending.set(true);
    try{this.csv=await file.text();this.message.set('File selected. Preview it before importing.');}
    catch{this.message.set('Unable to read this file.');}
    finally{this.pending.set(false);}
  }
  invalidate(){this.preview.set(null);this.requestKey='';}
  validate(){
    if(this.pending()||!this.csv)return;
    this.pending.set(true);this.message.set('');this.preview.set(null);
    const csv=this.csv,source=this.source;
    this.http.post<Preview>('/api/admin/preview',{csv,source},{headers:this.headers()}).pipe(finalize(()=>this.pending.set(false))).subscribe({
      next:result=>{this.approvedCsv=csv;this.approvedSource=source;this.requestKey=crypto.randomUUID();this.preview.set(result);},
      error:error=>this.error(error),
    });
  }
  import(){
    if(this.pending()||!this.preview()||this.csv!==this.approvedCsv||this.source!==this.approvedSource)return;
    this.pending.set(true);this.message.set('');
    this.http.post('/api/admin/imports',{csv:this.approvedCsv,source:this.approvedSource,requestKey:this.requestKey},{headers:this.headers()})
      .pipe(finalize(()=>this.pending.set(false))).subscribe({
        next:()=>{this.preview.set(null);this.message.set('Import saved. New books are queued for automatic indexing.');this.loadJobs();},
        error:error=>this.error(error),
      });
  }
  loadJobs(){
    if(!this.reader.session().isAdmin)return;
    this.http.get<{jobs:ImportJob[]}>('/api/admin/imports',{transferCache:false}).subscribe({
      next:value=>{if(this.reader.session().isAdmin)this.jobs.set(value.jobs);},
      error:error=>this.error(error),
    });
  }
  retry(job:ImportJob){
    if(this.pending())return;
    this.pending.set(true);
    this.http.post(`/api/admin/imports/${job.id}/retry`,{},{headers:this.headers()}).pipe(finalize(()=>this.pending.set(false))).subscribe({
      next:()=>{this.message.set('Retry queued. Already indexed books are skipped.');this.loadJobs();},error:error=>this.error(error),
    });
  }
}
