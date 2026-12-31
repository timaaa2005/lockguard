import { readFileSync, statSync, appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_FILE_BYTES = 32 * 1024 * 1024;
const MAX_DISPLAY_FINDINGS = 200;
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const stringFields = ['version', 'integrity', 'resolved'];
const booleanFields = ['link', 'hasInstallScript'];

function packages(lock) {
  // npm package-lock v2/v3 packages map: https://github.com/npm/cli/blob/latest/docs/lib/content/configuring-npm/package-lock-json.md
  if (!isRecord(lock) || ![2, 3].includes(lock.lockfileVersion) || !isRecord(lock.packages)) {
    throw new Error('Expected npm package-lock.json v2 or v3 with a packages object.');
  }
  const result = new Map();
  for (const [path, record] of Object.entries(lock.packages)) {
    if (!isRecord(record)) throw new Error('Invalid package record.');
    if (!path.split('/').includes('node_modules')) continue;
    if (stringFields.some(key => Object.hasOwn(record,key) && record[key] !== undefined && typeof record[key] !== 'string') ||
        booleanFields.some(key => Object.hasOwn(record,key) && record[key] !== undefined && typeof record[key] !== 'boolean')) {
      throw new Error('Invalid package metadata.');
    }
    if (record.link !== true) result.set(path,record);
  }
  return result;
}

function source(resolved) {
  if (!resolved) return null;
  try {
    const parsed = new URL(resolved);
    if (parsed.protocol === 'file:') return 'file:';
    return parsed.host ? `${parsed.protocol}//${parsed.host}` : null;
  } catch { return null; }
}

function changed(a,b) {
  return stringFields.some(key => a[key] !== b[key]) || Boolean(a.hasInstallScript) !== Boolean(b.hasInstallScript);
}

export function compare(before,after) {
  const old = packages(before), current = packages(after);
  const changes = { added:0,removed:0,changed:0 };
  const findings = [];
  for(const path of [...current.keys()].sort()) {
    const a=old.get(path), b=current.get(path);
    const add=code=>findings.push({code,path});
    if (!a) changes.added++;
    else if (changed(a,b)) changes.changed++;
    if (b.hasInstallScript === true && (!a || changed(a,b))) add('install-script');
    if (a?.integrity && !b.integrity) add('integrity-removed');
    if (a?.version && a.version === b.version && a.integrity && b.integrity && a.integrity !== b.integrity) add('integrity-changed');
    const previous=source(a?.resolved), next=source(b.resolved);
    if (previous && next && previous !== next) add('source-changed');
    else if (!previous && next && next !== 'https://registry.npmjs.org') add('non-default-source');
  }
  for(const path of old.keys()) if (!current.has(path)) changes.removed++;
  return { changes,findings };
}

const labels = {
  'install-script':'Install script declared by a new or changed package; inspect before running.',
  'integrity-changed':'Recorded integrity changed without a version change; verify the artifact.',
  'integrity-removed':'Previously recorded integrity is absent; investigate the change.',
  'source-changed':'Resolved source changed (protocol or host/port); verify the new source.',
  'non-default-source':'Non-default source newly observed; verify this is intentional.'
};

function displayPath(path) {
  // Restrict output to safe readable characters, including when used in CI Markdown/logs.
  return path.slice(0,240).replace(/[^A-Za-z0-9_@./-]/g,'?') + (path.length>240 ? '…' : '');
}

export function formatReport(result) {
  const {changes,findings}=result;
  const lines=['# LockGuard dependency review','',`Added: ${changes.added} · Removed: ${changes.removed} · Changed: ${changes.changed}`,`Review findings: ${findings.length}`,''];
  for(const {code,path} of findings.slice(0,MAX_DISPLAY_FINDINGS)) lines.push(`- \`${displayPath(path)}\`: ${labels[code]}`);
  if(findings.length>MAX_DISPLAY_FINDINGS) {
    lines.push(`- ${findings.length-MAX_DISPLAY_FINDINGS} more findings omitted from display.`, '', 'All finding counts:');
    for (const code of Object.keys(labels)) {
      const count=findings.filter(f=>f.code===code).length;
      if(count) lines.push(`- ${code}: ${count}`);
    }
  }
  if(!findings.length) lines.push('No supported risk signals detected.');
  lines.push('','Metadata signals only; not a vulnerability scan or proof of safety.','');
  return lines.join('\n');
}

function readLock(path, side) {
  try {
    const stat=statSync(path);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) throw new Error();
    const data=readFileSync(path);
    if (data.length>MAX_FILE_BYTES) throw new Error();
    return JSON.parse(data.toString('utf8'));
  } catch {
    // Never echo filenames or parser errors containing untrusted text.
    throw new Error(`${side} lockfile could not be read as JSON (regular file, maximum 32 MiB).`);
  }
}

function main() {
  const args=process.argv.slice(2);
  const actionMode=args.length===0 && process.env.GITHUB_ACTIONS==='true' && (process.env.INPUT_BEFORE!==undefined || process.env.INPUT_AFTER!==undefined);
  const [before,after]=actionMode ? [process.env.INPUT_BEFORE,process.env.INPUT_AFTER] : args;
  if ((!actionMode && args.length!==2) || !before?.trim() || !after?.trim()) {
    console.error('Usage: node src/lockguard.mjs <before-lockfile> <after-lockfile>');
    return 2;
  }
  try {
    const result=compare(readLock(before,'Before'),readLock(after,'After'));
    const report=formatReport(result);
    if(actionMode && process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report+'\n');
    console.log(report);
    return result.findings.length ? 1 : 0;
  } catch (error) {
    const safeErrors = ['Expected npm package-lock.json v2 or v3 with a packages object.','Invalid package record.','Invalid package metadata.','Before lockfile could not be read as JSON (regular file, maximum 32 MiB).','After lockfile could not be read as JSON (regular file, maximum 32 MiB).'];
    console.error(safeErrors.includes(error.message) ? error.message : 'Failed to generate the report.');
    return 2;
  }
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) process.exitCode=main();
