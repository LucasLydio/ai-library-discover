import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

test('release updates existing images/traffic without sending Terraform-owned configuration', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'release-contract-'));
  const bin = join(folder, 'bin');
  await mkdir(bin);
  const report = join(folder, 'calls.jsonl');
  const mock = join(folder, 'mock.mjs');
  const forward = (path) => path.replaceAll('\\', '/');
  const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
  try {
    await writeFile(
      mock,
      `
import {appendFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const [tool,...args]=process.argv.slice(2);
appendFileSync(process.env.CONTRACT_REPORT,JSON.stringify({tool,args})+'\\n');
if(tool==='git'){console.log((process.env.CONTRACT_MAIN_SHA??process.env.GITHUB_SHA)+'\\trefs/heads/main');}
else if(tool==='gcloud'){
  if(args.slice(0,3).join(' ')==='run services describe')console.log(JSON.stringify({status:{url:process.env.PUBLIC_ORIGIN,traffic:[{tag:'candidate',url:'https://candidate---library-example.run.app'}]},metadata:{annotations:{'run.googleapis.com/urls':JSON.stringify([process.env.PUBLIC_ORIGIN,'https://library-123.example.run.app'])}}}));
  else if(args.includes('update')){
    const allowed=new Set(['--project','--region','--quiet','--image','--revision-suffix','--no-traffic','--tag']);
    if(args.some(a=>a.startsWith('--')&&!allowed.has(a)))throw Error('Release attempted to mutate infrastructure configuration');
  }else if(!args.includes('configure-docker')&&!args.includes('execute')&&!args.includes('update-traffic'))throw Error('Unexpected cloud operation');
}else if(tool==='node'){
  if(args[0]?.includes('smoke-'))process.exit(args[0]==='deploy/smoke-release.mjs'&&process.env.CONTRACT_FAIL_SMOKE==='true'?1:0);
  const result=spawnSync(process.execPath,args,{stdio:'inherit'});process.exit(result.status??1);
}else if(tool!=='docker')throw Error('Unexpected tool');
`,
    );
    for (const tool of ['gcloud', 'git', 'node', 'docker'])
      await writeFile(
        join(bin, tool),
        `#!/usr/bin/env bash\nexec ${quote(forward(process.execPath))} ${quote(forward(mock))} ${quote(tool)} "$@"\n`,
        { mode: 0o755 },
      );
    const env = {
      ...process.env,
      GCP_PROJECT_ID: 'example-project',
      GCP_REGION: 'example-region',
      GCP_ARTIFACT_REPOSITORY: 'example-images',
      GCP_SERVICE: 'library',
      PUBLIC_ORIGIN: 'https://library-example.run.app',
      GITHUB_SHA: 'a'.repeat(40),
      RUNNER_TEMP: forward(folder),
      CONTRACT_REPORT: report,
    };
    const oldPath = process.env.PATH ?? process.env.Path ?? '';
    for (const key of Object.keys(env)) if (key.toUpperCase() === 'PATH') delete env[key];
    const unixBin =
      process.platform === 'win32'
        ? forward(bin).replace(/^([A-Za-z]):/, (_, drive) => '/' + drive.toLowerCase())
        : bin;
    env.CONTRACT_PATH = unixBin + ':' + (process.platform === 'win32' ? '/usr/bin:/bin' : oldPath);
    const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
    const result = spawnSync(
      bash,
      ['--noprofile', '--norc', '-c', 'export PATH="$CONTRACT_PATH"; exec bash deploy/release.sh'],
      { env, encoding: 'utf8', timeout: 30000 },
    );
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const calls = (await readFile(report, 'utf8')).trim().split('\n').map(JSON.parse);
    const updates = calls.filter((c) => c.tool === 'gcloud' && c.args.includes('update'));
    assert.equal(updates.length, 3);
    assert.equal(
      calls.filter((c) => c.tool === 'gcloud' && c.args.includes('update-traffic')).length,
      1,
    );
    const promotion = calls.findIndex(
      (c) => c.tool === 'gcloud' && c.args.includes('update-traffic'),
    );
    const smoke = calls.findIndex(
      (c) => c.tool === 'node' && c.args[0] === 'deploy/smoke-release.mjs',
    );
    assert.ok(
      smoke >= 0 && promotion > smoke,
      'Traffic promotion must follow candidate verification',
    );
    await writeFile(report, '');
    const failed = spawnSync(
      bash,
      ['--noprofile', '--norc', '-c', 'export PATH="$CONTRACT_PATH"; exec bash deploy/release.sh'],
      { env: { ...env, CONTRACT_FAIL_SMOKE: 'true' }, encoding: 'utf8', timeout: 30000 },
    );
    assert.notEqual(failed.status, 0, 'Candidate smoke failure must fail the release');
    const failedCalls = (await readFile(report, 'utf8')).trim().split('\n').map(JSON.parse);
    assert.ok(
      !failedCalls.some((c) => c.args.includes('update-traffic')),
      'Failed candidates must not receive traffic',
    );
    await writeFile(report, '');
    const stale = spawnSync(
      bash,
      ['--noprofile', '--norc', '-c', 'export PATH="$CONTRACT_PATH"; exec bash deploy/release.sh'],
      { env: { ...env, CONTRACT_MAIN_SHA: 'b'.repeat(40) }, encoding: 'utf8', timeout: 30000 },
    );
    assert.equal(stale.status, 0, 'Superseded releases should skip cleanly');
    const staleCalls = (await readFile(report, 'utf8')).trim().split('\n').map(JSON.parse);
    assert.ok(
      staleCalls.every((c) => c.tool === 'git'),
      'Superseded commits must not touch the cloud or registry',
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
