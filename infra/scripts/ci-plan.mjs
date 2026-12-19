import { writeFile, appendFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

export function planFingerprint(plan) {
  const stable = (value) =>
    Array.isArray(value)
      ? value.map(stable)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((k) => [k, stable(value[k])]),
          )
        : value;
  const changes = (plan.resource_changes ?? [])
    .filter(
      (r) => r.change?.importing || r.change?.actions?.some((a) => !['no-op', 'read'].includes(a)),
    )
    .map((r) => ({ address: r.address, change: r.change }))
    .sort((a, b) => a.address.localeCompare(b.address));
  return createHash('sha256')
    .update(JSON.stringify(stable({ resources: changes, outputs: plan.output_changes ?? {} })))
    .digest('hex');
}

export function summarizePlan(plan) {
  if (
    !plan?.planned_values ||
    plan.errored ||
    plan.complete === false ||
    plan.deferred_changes?.length
  )
    throw Error('Invalid or incomplete Terraform plan');
  const summary = { imports: 0, creates: 0, updates: 0, deletes: 0, outputs: 0 };
  for (const r of plan.resource_changes ?? []) {
    const actions = r.change?.actions;
    if (!Array.isArray(actions) || !actions.length) throw Error('Missing resource actions');
    if (actions.includes('delete') || actions.includes('forget'))
      throw Error(`Destructive infrastructure plan rejected: ${r.address}`);
    if (actions.some((a) => !['no-op', 'read', 'create', 'update'].includes(a)))
      throw Error('Unknown Terraform action');
    if (r.change.importing) summary.imports++;
    if (actions.includes('create')) summary.creates++;
    if (actions.includes('update')) summary.updates++;
  }
  summary.outputs = Object.values(plan.output_changes ?? {}).filter((output) =>
    output.actions?.some((action) => action !== 'no-op'),
  ).length;
  return summary;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    // Full plan/config values stay in private runner files, not public job logs.
    const result = spawnSync(
      'terraform',
      [
        '-chdir=infra/portfolio',
        'plan',
        '-input=false',
        '-parallelism=3',
        `-lock=${process.env.TF_PLAN_LOCK ?? 'false'}`,
        '-out=ci.tfplan',
      ],
      { encoding: 'utf8', maxBuffer: 30 * 1024 * 1024 },
    );
    await writeFile(
      'infra/portfolio/ci-plan.log',
      (result.stdout ?? '') + '\n' + (result.stderr ?? ''),
    );
    if (result.status !== 0)
      throw Error('Terraform plan failed; operator must inspect the private runner diagnostics');
    const shown = spawnSync('terraform', ['-chdir=infra/portfolio', 'show', '-json', 'ci.tfplan'], {
      encoding: 'utf8',
      maxBuffer: 30 * 1024 * 1024,
    });
    if (shown.status !== 0) throw Error('Unable to inspect saved plan');
    await writeFile('infra/portfolio/ci.tfplan.json', shown.stdout);
    const plan = JSON.parse(shown.stdout),
      summary = summarizePlan(plan),
      fingerprint = planFingerprint(plan);
    if (
      process.env.EXPECTED_PLAN_FINGERPRINT &&
      fingerprint !== process.env.EXPECTED_PLAN_FINGERPRINT
    )
      throw Error('Plan changed since approval; generate and review a fresh plan');
    const changes = summary.imports + summary.creates + summary.updates + summary.outputs > 0;
    if (process.env.GITHUB_OUTPUT)
      await appendFile(
        process.env.GITHUB_OUTPUT,
        `changes=${changes}\nfingerprint=${fingerprint}\n`,
      );
    if (process.env.GITHUB_STEP_SUMMARY)
      await appendFile(
        process.env.GITHUB_STEP_SUMMARY,
        `Terraform plan: ${summary.imports} imports, ${summary.creates} additions, ${summary.updates} updates, 0 deletions, ${summary.outputs} output changes. Full plan values are not published.\n`,
      );
    console.log(JSON.stringify({ ...summary, changes, fingerprint }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
