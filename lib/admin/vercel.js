'use strict';

// Vercel API client for the admin board.
//
// Env:
//   VERCEL_TOKEN     personal/team token with read access to the projects
//   VERCEL_TEAM_ID   team_… (optional when the token has a single scope)
//
// Only reads: projects, their recent deployments, and domains.

const API = 'https://api.vercel.com';
const TIMEOUT_MS = 12000;

function readConfig(env = process.env) {
  return {
    token: env.VERCEL_TOKEN || '',
    teamId: env.VERCEL_TEAM_ID || 'team_8jhfDBoZk8HXQh0QM82rADbk',
  };
}

async function vercelGet(path, { token, teamId } = readConfig()) {
  if (!token) throw new Error('VERCEL_TOKEN is not configured.');
  const url = new URL(`${API}${path}`);
  if (teamId) url.searchParams.set('teamId', teamId);

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error?.message || `Vercel API ${response.status}`);
  }
  return payload;
}

function iso(value) {
  return value ? new Date(value).toISOString() : null;
}

function deploymentSummary(deployment) {
  if (!deployment) return null;
  const meta = deployment.meta || {};
  const started = deployment.buildingAt || deployment.createdAt;
  const finished = deployment.readyAt || deployment.ready;
  return {
    id: deployment.uid || deployment.id,
    state: deployment.readyState || 'UNKNOWN',
    target: deployment.target || (meta.githubCommitRef ? 'preview' : 'production'),
    url: deployment.url ? `https://${deployment.url}` : null,
    createdAt: iso(deployment.createdAt),
    buildMs: started && finished ? Math.max(0, finished - started) : null,
    commit: {
      message: (meta.githubCommitMessage || '').split('\n')[0].slice(0, 120),
      ref: meta.githubCommitRef || '',
      sha: (meta.githubCommitSha || '').slice(0, 7),
      author: meta.githubCommitAuthorName || '',
    },
  };
}

async function listProjects(config = readConfig()) {
  const data = await vercelGet('/v9/projects?limit=100', config);
  return data.projects || [];
}

async function listDeployments(projectId, config = readConfig(), limit = 6) {
  const data = await vercelGet(`/v6/deployments?limit=${limit}&projectId=${encodeURIComponent(projectId)}`, config);
  return data.deployments || [];
}

async function listDomains(projectId, config = readConfig()) {
  const data = await vercelGet(`/v9/projects/${encodeURIComponent(projectId)}/domains`, config);
  return (data.domains || []).map((domain) => ({
    name: domain.name,
    verified: Boolean(domain.verified),
    redirect: domain.redirect || null,
    gitBranch: domain.gitBranch || null,
  }));
}

// One call for the board: projects (already carry latestDeployments) + their
// recent deployments + domains, fetched in parallel per project.
async function fetchBoard(config = readConfig()) {
  const projects = await listProjects(config);

  const enriched = await Promise.all(projects.map(async (project) => {
    const [deployments, domains] = await Promise.all([
      listDeployments(project.id, config).catch(() => []),
      listDomains(project.id, config).catch(() => []),
    ]);

    const summaries = deployments.map(deploymentSummary);
    const production = summaries.find((item) => item.target === 'production') || null;
    const latest = summaries[0] || null;
    const failures = summaries.filter((item) => ['ERROR', 'CANCELED'].includes(item.state));

    return {
      id: project.id,
      name: project.name,
      framework: project.framework || null,
      updatedAt: iso(project.updatedAt),
      production,
      latest,
      domains,
      recent: summaries.slice(0, 5),
      failuresLast5: failures.length,
      url: domains.length ? `https://${domains[0].name}` : (production?.url || null),
    };
  }));

  enriched.sort((a, b) => {
    const left = a.production?.createdAt || a.updatedAt || '';
    const right = b.production?.createdAt || b.updatedAt || '';
    return right.localeCompare(left);
  });

  return enriched;
}

module.exports = {
  deploymentSummary,
  fetchBoard,
  listDeployments,
  listDomains,
  listProjects,
  readConfig,
  vercelGet,
};
