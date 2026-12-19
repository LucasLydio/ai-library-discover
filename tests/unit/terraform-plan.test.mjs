import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewPlan } from '../../infra/scripts/review-plan.mjs';
import { summarizePlan, planFingerprint } from '../../infra/scripts/ci-plan.mjs';
const plan = (address, actions, importing) => ({
  planned_values: {},
  resource_changes: [{ address, change: { actions, importing } }],
});
test('adoption gate permits imports/read-only plans and rejects all resource mutations', () => {
  assert.equal(
    reviewPlan(plan('google_sql_database_instance.catalog', ['no-op'], { id: 'fixture' })).imports,
    1,
  );
  assert.equal(reviewPlan(plan('data.google_project.current', ['read'])).updates, 0);
  for (const actions of [['create'], ['update'], ['delete'], ['delete', 'create']])
    assert.throws(
      () => reviewPlan(plan('google_sql_database_instance.catalog', actions)),
      /mutation/,
    );
  assert.throws(() => reviewPlan({ planned_values: {}, complete: false }), /incomplete/);
  assert.throws(() => reviewPlan({}), /invalid/);
});
test('bootstrap exception is limited to creating the dedicated state bucket', () => {
  assert.equal(
    reviewPlan(plan('google_storage_bucket.state', ['create']), { bootstrap: true }).creates,
    1,
  );
  assert.throws(
    () => reviewPlan(plan('google_storage_bucket.other', ['create']), { bootstrap: true }),
    /mutation/,
  );
  assert.throws(
    () =>
      reviewPlan(plan('google_storage_bucket.state', ['delete', 'create']), { bootstrap: true }),
    /mutation/,
  );
});
test('controlled CI plans allow additions/updates but reject destruction and incomplete plans', () => {
  assert.equal(summarizePlan(plan('google_service_account.example', ['create'])).creates, 1);
  assert.equal(summarizePlan(plan('google_cloud_run_v2_service.web', ['update'])).updates, 1);
  assert.throws(
    () => summarizePlan(plan('google_sql_database_instance.catalog', ['delete', 'create'])),
    /Destructive/,
  );
  assert.throws(() => summarizePlan({ planned_values: {}, complete: false }), /incomplete/);
});
test('approved plan fingerprints detect changed values and ignore object key ordering', () => {
  const first = plan('example', ['update']);
  first.resource_changes[0].change.after = { a: 1, b: 2 };
  const reordered = structuredClone(first);
  reordered.resource_changes[0].change.after = { b: 2, a: 1 };
  assert.equal(planFingerprint(first), planFingerprint(reordered));
  reordered.resource_changes[0].change.after.a = 3;
  assert.notEqual(planFingerprint(first), planFingerprint(reordered));
  const outputOnly = {
    planned_values: {},
    output_changes: { service: { actions: ['update'], after: 'example' } },
  };
  assert.equal(summarizePlan(outputOnly).outputs, 1);
  assert.notEqual(planFingerprint(outputOnly), planFingerprint({ planned_values: {} }));
});
