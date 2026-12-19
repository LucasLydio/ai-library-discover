import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewPlan} from '../../infra/scripts/review-plan.mjs';
const plan=(address,actions,importing)=>({planned_values:{},resource_changes:[{address,change:{actions,importing}}]});
test('adoption gate permits imports/read-only plans and rejects all resource mutations',()=>{
  assert.equal(reviewPlan(plan('google_sql_database_instance.catalog',['no-op'],{id:'fixture'})).imports,1);
  assert.equal(reviewPlan(plan('data.google_project.current',['read'])).updates,0);
  for(const actions of [['create'],['update'],['delete'],['delete','create']])assert.throws(()=>reviewPlan(plan('google_sql_database_instance.catalog',actions)),/mutation/);
  assert.throws(()=>reviewPlan({planned_values:{},complete:false}),/incomplete/);
  assert.throws(()=>reviewPlan({}),/invalid/);
});
test('bootstrap exception is limited to creating the dedicated state bucket',()=>{
  assert.equal(reviewPlan(plan('google_storage_bucket.state',['create']),{bootstrap:true}).creates,1);
  assert.throws(()=>reviewPlan(plan('google_storage_bucket.other',['create']),{bootstrap:true}),/mutation/);
  assert.throws(()=>reviewPlan(plan('google_storage_bucket.state',['delete','create']),{bootstrap:true}),/mutation/);
});
