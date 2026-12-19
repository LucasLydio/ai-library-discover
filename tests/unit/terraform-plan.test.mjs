import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { reviewPlan } from '../../infra/scripts/review-plan.mjs';
// Exercise the actual workflow code, not a second implementation of its policy.
const workflow = readFileSync(
  new URL('../../.github/workflows/infrastructure.yml', import.meta.url),
  'utf8',
);
const block = workflow.match(
  /^([ \t]*)node --input-type=module <<'PLAN_REVIEW'\r?\n([\s\S]*?)^\1PLAN_REVIEW[ \t]*\r?$/m,
);
assert.ok(block, 'The workflow must contain its inline saved-plan reviewer');
const reviewer = block[2]
  .split(/\r?\n/)
  .map((line) => (line.startsWith(block[1]) ? line.slice(block[1].length) : line))
  .join('\n');
function inspectPlan(value, { expectedFingerprint } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'terraform-workflow-'));
  try {
    const stack = join(folder, 'infra', 'portfolio');
    mkdirSync(stack, { recursive: true });
    writeFileSync(
      join(stack, 'ci.tfplan.json'),
      typeof value === 'string' ? value : JSON.stringify(value),
    );
    const outputs = join(folder, 'outputs');
    const summary = join(folder, 'summary');
    const env = { ...process.env, GITHUB_OUTPUT: outputs, GITHUB_STEP_SUMMARY: summary };
    delete env.EXPECTED_PLAN_FINGERPRINT;
    if (expectedFingerprint) env.EXPECTED_PLAN_FINGERPRINT = expectedFingerprint;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', reviewer], {
      cwd: folder,
      env,
      encoding: 'utf8',
      timeout: 10000,
    });
    return {
      ...result,
      summary: result.status === 0 ? JSON.parse(result.stdout) : undefined,
      outputs: existsSync(outputs) ? readFileSync(outputs, 'utf8') : '',
      markdown: existsSync(summary) ? readFileSync(summary, 'utf8') : '',
    };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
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
  const created = inspectPlan(plan('google_service_account.example', ['create']));
  assert.equal(created.status, 0, created.stderr);
  assert.equal(created.summary.creates, 1);
  assert.match(created.outputs, /changes=true/);
  assert.equal(inspectPlan(plan('google_cloud_run_v2_service.web', ['update'])).summary.updates, 1);
  for (const actions of [
    ['delete'],
    ['delete', 'create'],
    ['create', 'delete'],
    ['forget'],
    ['unexpected'],
    [],
  ]) {
    const result = inspectPlan(plan('google_sql_database_instance.catalog', actions));
    assert.notEqual(result.status, 0);
    assert.equal(result.outputs, '', 'Rejected plans must not produce successful job outputs');
  }
  const incomplete = inspectPlan({ planned_values: {}, complete: false });
  assert.notEqual(incomplete.status, 0);
  assert.match(incomplete.stderr, /incomplete/);
});
test('approved plan fingerprints detect changed values and ignore object key ordering', () => {
  const first = plan('example', ['update']);
  first.resource_changes[0].change.after = { a: 1, b: 2 };
  const reordered = structuredClone(first);
  reordered.resource_changes[0].change.after = { b: 2, a: 1 };
  const original = inspectPlan(first).summary.fingerprint;
  const approved = inspectPlan(reordered, { expectedFingerprint: original });
  assert.equal(approved.status, 0, approved.stderr);
  assert.equal(original, approved.summary.fingerprint);
  reordered.resource_changes[0].change.after.a = 3;
  const changed = inspectPlan(reordered, { expectedFingerprint: original });
  assert.notEqual(changed.status, 0);
  assert.match(changed.stderr, /changed since approval/);
  assert.equal(changed.outputs, '');
  const outputOnly = {
    planned_values: {},
    output_changes: { service: { actions: ['update'], after: 'example' } },
  };
  assert.equal(inspectPlan(outputOnly).summary.outputs, 1);
  assert.notEqual(
    inspectPlan(outputOnly).summary.fingerprint,
    inspectPlan({ planned_values: {} }).summary.fingerprint,
  );
});

test('workflow skips apply for unchanged plans and keeps plan values out of public summaries', () => {
  const unchanged = inspectPlan(plan('example', ['no-op']));
  assert.equal(unchanged.status, 0, unchanged.stderr);
  assert.equal(unchanged.summary.changes, false);
  assert.match(unchanged.outputs, /changes=false/);
  const changed = plan('example', ['update']);
  changed.resource_changes[0].change.after = { private: 'private-fixture-value' };
  const result = inspectPlan(changed);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(
    ![result.stdout, result.stderr, result.outputs, result.markdown].some((text) =>
      text.includes('private-fixture-value'),
    ),
  );
  const malformed = inspectPlan('{"private":"private-fixture-value"');
  assert.notEqual(malformed.status, 0);
  assert.match(malformed.stderr, /JSON is invalid/);
  assert.ok(!malformed.stderr.includes('private-fixture-value'));
});

test('workflow shell commands preserve private diagnostics, lock modes and stale-main protection', () => {
  function runBlock(marker, text = workflow) {
    const lines = text.split(/\r?\n/);
    const start = lines.findIndex((line) => line.trim() === marker);
    assert.ok(start >= 0, `Missing workflow block: ${marker}`);
    const indent = lines[start].match(/^ */)[0].length + 2;
    const body = [];
    for (const line of lines.slice(start + 1)) {
      if (line.trim() && !line.startsWith(' '.repeat(indent))) break;
      body.push(line.slice(indent));
    }
    return body.join('\n');
  }
  const planning = runBlock('run: &terraform_plan |');
  const applySection = workflow.slice(workflow.indexOf('- name: Apply saved main plan'));
  const applyingShell = runBlock('run: |', applySection);
  assert.match(
    workflow,
    /run: \*terraform_plan/,
    'Approved re-plan must reuse the reviewed commands',
  );
  const folder = mkdtempSync(join(tmpdir(), 'terraform-shell-'));
  const forward = (value) => value.replaceAll('\\', '/');
  const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
  try {
    const bin = join(folder, 'bin');
    mkdirSync(bin);
    mkdirSync(join(folder, 'infra', 'portfolio'), { recursive: true });
    const report = join(folder, 'calls');
    const mock = join(folder, 'mock.mjs');
    writeFileSync(
      mock,
      `
import {appendFileSync, writeFileSync} from 'node:fs';
const [tool,...args]=process.argv.slice(2);
appendFileSync(process.env.CONTRACT_REPORT,JSON.stringify({tool,args})+'\\n');
if(tool==='git')console.log((process.env.REMOTE_MAIN_SHA??process.env.GITHUB_SHA)+'\\trefs/heads/main');
else if(tool==='terraform'){
  if(args.includes('show'))console.log(JSON.stringify({planned_values:{},resource_changes:[{address:'example',change:{actions:['update'],after:{private:'private-fixture-value'}}}]}));
  else{console.log('private-fixture-value');if(args.includes('plan'))writeFileSync('infra/portfolio/ci.tfplan','saved-plan-probe');}
}else if(tool!=='gcloud')throw Error('Unexpected tool');
`,
    );
    for (const tool of ['gcloud', 'terraform', 'git']) {
      writeFileSync(
        join(bin, tool),
        `#!/usr/bin/env bash\nexec ${quote(forward(process.execPath))} ${quote(forward(mock))} ${quote(tool)} "$@"\n`,
        { mode: 0o755 },
      );
    }
    writeFileSync(
      join(bin, 'node'),
      `#!/usr/bin/env bash\nexec ${quote(forward(process.execPath))} "$@"\n`,
      { mode: 0o755 },
    );
    const unixBin =
      process.platform === 'win32'
        ? forward(bin).replace(/^([A-Za-z]):/, (_, drive) => '/' + drive.toLowerCase())
        : bin;
    const env = {
      ...process.env,
      CONTRACT_REPORT: report,
      CONTRACT_PATH:
        unixBin + ':' + (process.platform === 'win32' ? '/usr/bin:/bin' : process.env.PATH),
      TF_STATE_BUCKET: 'fixture-bucket',
      GITHUB_REF: 'refs/heads/main',
      GITHUB_EVENT_NAME: 'push',
      GITHUB_SHA: 'a'.repeat(40),
      EXPECTED_SHA: 'a'.repeat(40),
      GITHUB_OUTPUT: join(folder, 'outputs'),
      GITHUB_STEP_SUMMARY: join(folder, 'summary'),
    };
    delete env.EXPECTED_PLAN_FINGERPRINT;
    delete env.TF_PLAN_LOCK;
    delete env.REMOTE_MAIN_SHA;
    const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
    const run = (script, overrides = {}) =>
      spawnSync(
        bash,
        ['--noprofile', '--norc', '-c', 'export PATH="$CONTRACT_PATH"; exec bash -s'],
        {
          input: script,
          cwd: folder,
          env: { ...env, ...overrides },
          encoding: 'utf8',
          timeout: 30000,
        },
      );
    const calls = () =>
      existsSync(report)
        ? readFileSync(report, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse)
        : [];
    const initial = run(planning);
    assert.equal(initial.status, 0, initial.stderr);
    assert.ok(!initial.stdout.includes('private-fixture-value'));
    assert.ok(!initial.stderr.includes('private-fixture-value'));
    assert.match(
      readFileSync(join(folder, 'infra/portfolio/ci-plan.log'), 'utf8'),
      /private-fixture-value/,
    );
    assert.ok(
      calls().some((call) => call.args.includes('plan') && call.args.includes('-lock=false')),
    );
    const fingerprint = JSON.parse(initial.stdout).fingerprint;
    const replan = run(planning, { TF_PLAN_LOCK: 'true', EXPECTED_PLAN_FINGERPRINT: fingerprint });
    assert.equal(replan.status, 0, replan.stderr);
    assert.ok(
      calls().some((call) => call.args.includes('plan') && call.args.includes('-lock=true')),
    );
    const applied = run(applyingShell);
    assert.equal(applied.status, 0, applied.stderr);
    assert.ok(
      calls().some(
        (call) =>
          call.args.includes('apply') &&
          call.args.includes('ci.tfplan') &&
          call.args.includes('-lock-timeout=120s'),
      ),
    );
    writeFileSync(report, '');
    const stale = run(applyingShell, { REMOTE_MAIN_SHA: 'b'.repeat(40) });
    assert.notEqual(stale.status, 0);
    assert.match(stale.stdout, /plan is stale/);
    assert.ok(
      calls().every((call) => call.tool === 'git'),
      'Stale main must not invoke Terraform apply',
    );
    writeFileSync(report, '');
    const pr = run(planning, {
      GITHUB_REF: 'refs/pull/8/merge',
      GITHUB_EVENT_NAME: 'pull_request',
    });
    assert.notEqual(pr.status, 0);
    assert.equal(calls().length, 0, 'PRs must be rejected before cloud commands');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
