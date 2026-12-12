import { Router } from 'express';
import crypto from 'crypto';

export const runnerControlRouter = Router();

function authorized(req: any): boolean {
  const expected = String(process.env.RUNNER_CONTROL_TOKEN || '');
  const supplied = String(req.header('x-runner-control-token') || '');
  if (!expected || !supplied || expected.length !== supplied.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(supplied));
}

runnerControlRouter.use((req, res, next) => {
  if (!authorized(req)) return res.status(401).json({ ok: false, error: 'unauthorized' });
  next();
});

runnerControlRouter.get('/status', (_req, res) => {
  res.json({
    ok: true,
    service: 'unified7-runner-control',
    mode: 'read-only-status-and-ci-dispatch',
    timestamp: new Date().toISOString(),
    githubConfigured: Boolean(process.env.RUNNER_GITHUB_TOKEN),
    repository: process.env.RUNNER_GITHUB_REPOSITORY || 'whenwerisee-spec/unified7',
    branch: process.env.RUNNER_GITHUB_BRANCH || 'main',
    actions: ['dispatch-ci']
  });
});

runnerControlRouter.post('/ci/dispatch', async (req, res) => {
  const workflow = String(req.body?.workflow || 'runner-ci.yml');
  const allowed = new Set(['runner-ci.yml']);
  if (!allowed.has(workflow)) return res.status(400).json({ ok: false, error: 'workflow_not_allowed' });

  const token = String(process.env.RUNNER_GITHUB_TOKEN || '');
  const repository = String(process.env.RUNNER_GITHUB_REPOSITORY || 'whenwerisee-spec/unified7');
  const branch = String(process.env.RUNNER_GITHUB_BRANCH || 'main');
  if (!token) return res.status(503).json({ ok: false, error: 'github_runner_not_configured' });

  try {
    const response = await fetch(`https://api.github.com/repos/${repository}/actions/workflows/${workflow}/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ ref: branch })
    });
    if (!response.ok) {
      const body = await response.text();
      return res.status(502).json({ ok: false, error: 'github_dispatch_failed', status: response.status, detail: body.slice(0, 500) });
    }
    res.status(202).json({ ok: true, dispatched: workflow, repository, branch, requestedAt: new Date().toISOString() });
  } catch (error: any) {
    res.status(502).json({ ok: false, error: 'github_request_failed', detail: String(error?.message || error).slice(0, 300) });
  }
});
