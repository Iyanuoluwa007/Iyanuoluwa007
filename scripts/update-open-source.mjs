// Regenerates the "Open Source" block of README.md from live GitHub data.
//
// Everything between the OPEN-SOURCE:START and OPEN-SOURCE:END markers is
// rewritten on each run. Run by .github/workflows/open-source.yml every day.
// If any GitHub call fails the script exits without touching README.md, so a
// bad run never replaces good numbers with partial ones.
//
// Local run:  GITHUB_TOKEN=$(gh auth token) node scripts/update-open-source.mjs

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const USER = process.env.GH_USER || 'Iyanuoluwa007';
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_PAT;
const README = new URL('../README.md', import.meta.url);
// Machine-readable copy of the same figures, read by the portfolio website
// (iyanuoluwaoke.vercel.app) so both always show the same numbers.
const JSON_OUT = new URL('../data/open-source.json', import.meta.url);
const START = '<!-- OPEN-SOURCE:START -->';
const END = '<!-- OPEN-SOURCE:END -->';

// Merged work GitHub can no longer show (a repository taken down). Kept from
// saved evidence and added to the live totals. Empty while every repository
// with merged work is public; never list a repository here that GitHub
// search still counts, or it is counted twice.
const STATIC_REPOS = [];

// Custom links for live rows: `url` replaces the default merged-PR search
// link, and `extra` is appended after the repository name.
const REPO_LINKS = {
  'microsoft/Olive': {
    url: 'https://github.com/microsoft/Olive/pulls?q=is%3Apr+state%3Aclosed+author%3AIyanuoluwa007',
    // Screenshots saved while the repository was temporarily withdrawn.
    extra: '([saved screenshots](https://github.com/Iyanuoluwa007/Iyanuoluwa007/blob/main/evidence/microsoft-olive.md))',
  },
};
const repoUrl = (repo) => REPO_LINKS[repo]?.url ?? prLink(repo);
const repoLabel = (repo) =>
  [`[${repo}](${repoUrl(repo)})`, REPO_LINKS[repo]?.extra].filter(Boolean).join(' ');

// Contributor rankings, fixed as captured in saved evidence (GitHub's ranks
// move daily, so they are not recalculated). Star counts and merged-PR counts
// in these lines are still filled in live. {stars} and {prs} are replaced.
const RANKINGS = [
  {
    repo: 'roboflow/supervision',
    text: '**Top 20** all-time contributor to [Roboflow supervision](https://github.com/roboflow/supervision/graphs/contributors) ({stars} stars), with {prs} merged PRs',
  },
  {
    repo: 'thedotmack/claude-mem',
    text: '**#14 of 69** contributors to [claude-mem](https://github.com/thedotmack/claude-mem/graphs/contributors) ({stars} stars), August to October 2026',
  },
  {
    repo: 'MervinPraison/PraisonAI',
    text: '**#24 of 66** contributors to [PraisonAI](https://github.com/MervinPraison/PraisonAI/graphs/contributors) ({stars} stars) in 2026, as of 1 November',
  },
];

// Facts that do not change day to day.
const STATIC_BULLETS = [
  'Intel OpenVINO [#38942](https://github.com/openvinotoolkit/openvino/pull/38942) closed [issue #23611](https://github.com/openvinotoolkit/openvino/issues/23611), open since March 2024 after four earlier attempts; shipped in the 2026.5 milestone',
  'Maintainer feedback: "Your reproduction matrix pinned down the real cause" (claude-mem owner, [#5089](https://github.com/thedotmack/claude-mem/pull/5089))',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function gh(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'profile-readme-updater',
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
    },
  });
  if (!res.ok && res.status !== 202) {
    throw new Error(`GET ${path} failed: ${res.status} ${await res.text()}`);
  }
  return { status: res.status, body: res.status === 202 ? null : await res.json() };
}

// Merged PRs authored by USER in public repositories USER does not own.
// `is:public` keeps private repositories out whichever token is used.
async function mergedPullRequests() {
  const q = encodeURIComponent(`type:pr author:${USER} is:merged is:public -user:${USER}`);
  const counts = new Map();
  let total = 0;
  for (let page = 1; page <= 10; page++) {
    const { body } = await gh(`/search/issues?q=${q}&per_page=100&page=${page}`);
    if (page === 1) total = body.total_count;
    for (const item of body.items) {
      const repo = item.repository_url.replace('https://api.github.com/repos/', '');
      counts.set(repo, (counts.get(repo) || 0) + 1);
    }
    if (body.items.length < 100) break;
    await sleep(2500); // stay well inside the search rate limit
  }
  const seen = [...counts.values()].reduce((a, b) => a + b, 0);
  if (seen !== total) throw new Error(`search returned ${seen} of ${total} merged PRs`);
  return counts;
}


const stars = async (repo) => (await gh(`/repos/${repo}`)).body.stargazers_count;
const fmtStars = (n) => (n >= 1000 ? `${Math.floor(n / 1000)}K+` : String(n));
const prLink = (repo) =>
  `https://github.com/${repo}/pulls?q=is%3Apr+author%3A${USER}+is%3Amerged`;

async function main() {
  const counts = await mergedPullRequests();

  const rows = [
    ...[...counts].map(([repo, merged]) => ({ label: repoLabel(repo), merged })),
    ...STATIC_REPOS.map((s) => ({
      label: s.url ? `[${s.name} (${s.note})](${s.url})` : `${s.name} (${s.note})`,
      merged: s.merged,
    })),
  ].sort((a, b) => b.merged - a.merged || a.label.localeCompare(b.label));

  const totalMerged = rows.reduce((a, r) => a + r.merged, 0);
  const totalRepos = rows.length;

  const bullets = [];
  const starCounts = {};
  for (const r of RANKINGS) {
    const prs = counts.get(r.repo) ?? 0;
    starCounts[r.repo] = await stars(r.repo);
    bullets.push(r.text.replace('{stars}', fmtStars(starCounts[r.repo])).replace('{prs}', String(prs)));
  }
  bullets.push(...STATIC_BULLETS);

  // UK date (YYYY-MM-DD), matching the midnight UK schedule.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  const block = [
    START,
    `**${totalMerged} merged pull requests in ${totalRepos} third-party repositories**, including **Microsoft Olive**, **Intel OpenVINO** and **Roboflow supervision**. Credited by name in the release notes of [Roboflow supervision 0.31.3](https://github.com/roboflow/supervision/releases/tag/0.31.3) and [REA agents](https://github.com/morluto/rea/releases/tag/rea-agents-6.7.0).`,
    '',
    ...bullets.map((b) => `- ${b}`),
    '',
    '| Project | Merged PRs |',
    '|---|---|',
    ...rows.map((r) => `| ${r.label} | ${r.merged} |`),
    '',
    `<sub>Updated automatically every day from the GitHub API. Last update: ${today}.</sub>`,
    END,
  ].join('\n');

  writeJson({
    updated: today,
    totalMerged,
    totalRepos,
    repos: [
      ...[...counts].map(([repo, merged]) => ({ repo, merged, url: repoUrl(repo) })),
      ...STATIC_REPOS.map((s) => ({ repo: s.name, merged: s.merged, url: s.url ?? null })),
    ].sort((a, b) => b.merged - a.merged || a.repo.localeCompare(b.repo)),
    stars: starCounts,
  });

  const readme = readFileSync(README, 'utf8');
  const a = readme.indexOf(START);
  const b = readme.indexOf(END);
  if (a === -1 || b === -1 || b < a) throw new Error('README markers not found');
  const current = readme.slice(a, b + END.length);
  // The date counts as a change, so "Last update" always shows the last
  // successful run even when the figures stay the same.
  if (current === block) {
    console.log('Open Source block already up to date.');
    return;
  }
  const next = readme.slice(0, a) + block + readme.slice(b + END.length);
  writeFileSync(README, next);
  console.log(`Open Source block updated: ${totalMerged} merged PRs in ${totalRepos} repositories.`);
}

// Write the JSON when a figure or the date changed.
function writeJson(data) {
  if (existsSync(JSON_OUT)) {
    const old = JSON.parse(readFileSync(JSON_OUT, 'utf8'));
    if (JSON.stringify(old) === JSON.stringify(data)) return;
  }
  mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
  writeFileSync(JSON_OUT, `${JSON.stringify(data, null, 2)}\n`);
  console.log('data/open-source.json updated.');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
