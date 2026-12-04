#!/usr/bin/env node
/**
 * UNIFIED7 owner-controlled validation runner.
 * This is a local execution tool, not a hosted worker or financial transaction agent.
 * It runs only a fixed allowlist of repository validation commands.
 */
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const task = process.argv[2] || 'validate';
const skipInstall = args.has('--skip-install');
const reportDir = resolve(root, '.unified7-runner');
const reportPath = resolve(reportDir, 'last-run.json');

const tasks = {
  validate: [
    ...(!skipInstall ? [{ name: 'install', command: 'npm', args: ['ci'] }] : []),
    { name: 'typecheck', command: 'npm', args: ['run', 'lint'] },
    { name: 'security-tests', command: 'npm', args: ['test'] },
    { name: 'production-build', command: 'npm', args: ['run', 'build'] }
  ],
  quick: [
    { name: 'typecheck', command: 'npm', args: ['run', 'lint'] },
    { name: 'production-build', command: 'npm', args: ['run', 'build'] }
  ]
};

if (!tasks[task]) {
  console.error('Usage: node scripts/unified7-local-runner.mjs [validate|quick] [--skip-install]');
  process.exit(2);
}

const startedAt = new Date().toISOString();
const results = [];
console.log('[UNIFIED7 runner] Owner-controlled local validation');
console.log(`[UNIFIED7 runner] Host: ${os.platform()} ${os.arch()} | Node ${process.version}`);
console.log('[UNIFIED7 runner] Financial operations: disabled; validation only.');

for (const step of tasks[task]) {
  const stepStartedAt = new Date().toISOString();
  console.log(`\n[UNIFIED7 runner] START ${step.name}: ${step.command} ${step.args.join(' ')}`);
  const result = await new Promise((resolveResult) => {
    const child = spawn(step.command, step.args, {
      cwd: root,
      stdio: 'inherit',
      shell: false,
      // Do not leak the caller's complete environment (which may contain API keys,
      // signing material, or production credentials) into npm lifecycle scripts.
      // Only pass the minimum OS variables needed to locate Node/npm and temp/home dirs.
      env: Object.fromEntries(
        ['PATH', 'HOME', 'USERPROFILE', 'SystemRoot', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP']
          .filter((key) => process.env[key])
          .map((key) => [key, process.env[key]])
          .concat([['CI', '1']])
      )
    });
    child.once('error', (error) => resolveResult({ code: 1, error: error.message }));
    child.once('close', (code, signal) => resolveResult({ code: code ?? 1, signal }));
  });
  results.push({
    name: step.name,
    command: step.command,
    args: step.args,
    startedAt: stepStartedAt,
    completedAt: new Date().toISOString(),
    exitCode: result.code,
    ...(result.signal ? { signal: result.signal } : {}),
    ...(result.error ? { error: result.error } : {})
  });
  console.log(`[UNIFIED7 runner] ${result.code === 0 ? 'PASS' : 'FAIL'} ${step.name} (exit ${result.code})`);
  if (result.code !== 0) break;
}

const report = {
  runner: 'unified7-owner-local',
  task,
  host: { platform: os.platform(), arch: os.arch(), node: process.version },
  startedAt,
  completedAt: new Date().toISOString(),
  status: results.length === tasks[task].length && results.every((r) => r.exitCode === 0) ? 'passed' : 'failed',
  financialOperationsEnabled: false,
  steps: results
};
await mkdir(reportDir, { recursive: true });
await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
console.log(`\n[UNIFIED7 runner] ${report.status.toUpperCase()}`);
console.log(`[UNIFIED7 runner] Report: ${reportPath}`);
process.exit(report.status === 'passed' ? 0 : 1);
