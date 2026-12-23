import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';

const token = process.env.GITHUB_TOKEN?.trim();
if (!token) {
  console.log('No GITHUB_TOKEN. Skipping GitHub fetch. The renderer can use cached or sample data.');
  process.exit(0);
}

const { username } = JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));

async function graphql(query, variables) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'github-profile-cards',
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`GitHub GraphQL returned HTTP ${response.status}`);
  const { data, errors } = await response.json();
  if (errors?.length) throw new Error(errors.map(error => error.message).join('\n'));
  return data;
}

// Use GitHub's default rolling calendar, including partial weeks and zero days.
const { user } = await graphql(`
  query Activity($login: String!) {
    user(login: $login) {
      followers { totalCount }
      contributionsCollection {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        contributionCalendar { weeks { contributionDays { date contributionCount } } }
        hasAnyRestrictedContributions
        commitContributionsByRepository(maxRepositories: 100) { repository { visibility } }
        pullRequestContributionsByRepository(maxRepositories: 100) { repository { visibility } }
        pullRequestReviewContributionsByRepository(maxRepositories: 100) { repository { visibility } }
        issueContributionsByRepository(maxRepositories: 100) { repository { visibility } }
        repositoryContributions(first: 100) { nodes { repository { visibility } } }
      }
    }
  }
`, { login: username });
if (!user) throw new Error(`GitHub user ${username} was not found`);

// Personal tokens can expose more activity than the workflow token. The calendar
// has only daily totals, so mixed visibility cannot safely be filtered afterward.
const activity = user.contributionsCollection;
const contributions = [
  ...activity.commitContributionsByRepository,
  ...activity.pullRequestContributionsByRepository,
  ...activity.pullRequestReviewContributionsByRepository,
  ...activity.issueContributionsByRepository,
  ...activity.repositoryContributions.nodes,
];
if (activity.hasAnyRestrictedContributions ||
    contributions.some(item => item.repository?.visibility !== 'PUBLIC')) {
  throw new Error('Mixed-visibility contributions. Use a public-only token to publish this calendar.');
}
const calendar = activity.contributionCalendar.weeks.flatMap(week =>
  week.contributionDays.map(day => ({ date: day.date, count: day.contributionCount }))
);

const languageFields = `
  edges { size node { name } }
  pageInfo { hasNextPage endCursor }
`;
const languageSizes = new Map();
async function countLanguages(repo) {
  let page = repo.languages;
  while (true) {
    for (const { node, size } of page.edges) {
      languageSizes.set(node.name, (languageSizes.get(node.name) ?? 0) + size);
    }
    if (!page.pageInfo.hasNextPage) break;
    const { node } = await graphql(`
      query MoreLanguages($id: ID!, $after: String!) {
        node(id: $id) {
          ... on Repository { languages(first: 100, after: $after) { ${languageFields} } }
        }
      }
    `, { id: repo.id, after: page.pageInfo.endCursor });
    page = node.languages;
  }
}

let stars = 0;
let repos = 0;
let cursor = null;
do {
  const { user: owner } = await graphql(`
    query Repositories($login: String!, $after: String) {
      user(login: $login) {
        repositories(first: 100, after: $after, privacy: PUBLIC, ownerAffiliations: [OWNER]) {
          pageInfo { hasNextPage endCursor }
          nodes {
            id isFork stargazerCount
            languages(first: 100) { ${languageFields} }
          }
        }
      }
    }
  `, { login: username, after: cursor });
  const { nodes, pageInfo } = owner.repositories;
  repos += nodes.length;
  for (const repo of nodes) {
    stars += repo.stargazerCount;
    // Do not attribute upstream code in forks to this profile.
    if (!repo.isFork) await countLanguages(repo);
  }
  cursor = pageInfo.hasNextPage ? pageInfo.endCursor : null;
} while (cursor);

const snapshot = {
  username,
  asOf: calendar.at(-1).date,
  calendar,
  commits: activity.totalCommitContributions,
  pullRequests: activity.totalPullRequestContributions,
  issues: activity.totalIssueContributions,
  stars,
  repos,
  followers: user.followers.totalCount,
  languages: Array.from(languageSizes, ([name, size]) => ({ name, size }))
    .sort((a, b) => b.size - a.size || a.name.localeCompare(b.name)),
};

const directory = new URL('./data/', import.meta.url);
await mkdir(directory, { recursive: true });
const temporary = new URL(`github-${process.pid}.tmp`, directory);
await writeFile(temporary, JSON.stringify(snapshot, null, 2) + '\n');
await rename(temporary, new URL('github.json', directory));
console.log(`Saved ${username}'s GitHub activity through ${snapshot.asOf} and ${repos} public repositories.`);
