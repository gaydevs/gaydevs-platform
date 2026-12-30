// Stateful gh boundary for tests only. Every response comes from local fixtures.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const base = process.env.SDD_SANDBOX_BASE;
if (!base || process.env.GH_BIN !== path.join(base, 'fake-gh')) throw new Error('Mandatory fake gh missing');
const args = process.argv.slice(2);
const file = path.join(base, 'github.json');
const state = JSON.parse(fs.readFileSync(file, 'utf8'));
state.reviewComments ||= {};
state.threads ||= {};
state.contents ||= {};
state.checkRuns ||= {};
state.reviews ||= {};
const flag = name => args[args.indexOf(name) + 1];
const method = args.includes('-X') ? flag('-X') : 'GET';
const endpoint = args[1];
const body = args.includes('--input') ? JSON.parse(fs.readFileSync(0, 'utf8')) : undefined;
const call = { method, endpoint, body, args };
fs.appendFileSync(path.join(base, 'github-calls.jsonl'), JSON.stringify(call) + '\n');
const save = () => fs.writeFileSync(file, JSON.stringify(state));
const output = value => process.stdout.write(value === undefined ? '' : JSON.stringify(value));
function pages(values) {
  const chunks = values.length ? values.map(value => [value]) : [[]];
  return args.includes('--paginate') ? (args.includes('--slurp') ? chunks : values) : chunks[0];
}
function nextId() {
  state.nextId = (state.nextId || 1000) + 1;
  return state.nextId;
}
function findThread(id) {
  const thread = Object.values(state.threads || {}).flat().find(item => item.id === id);
  assert.ok(thread, `unknown review thread ${id}`);
  return thread;
}
// Lines GitHub accepts a review comment on: the right side of every hunk.
function visibleLines(patch = '') {
  const lines = new Set();
  let line = 0;
  for (const text of patch.split('\n')) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
    if (hunk) { line = Number(hunk[1]); continue; }
    if (!line || text.startsWith('-') || text.startsWith('\\')) continue;
    lines.add(line);
    line += 1;
  }
  return lines;
}
function addReviewComment(number, fields) {
  const { thread, ...rest } = fields;
  const comment = { id: nextId(), user: { login: 'sandbox-bot' }, author_association: 'OWNER', created_at: '2026-01-01T00:00:00Z', ...rest };
  comment.html_url = `https://github.com/gaydevs/gaydevs-platform/pull/${number}#discussion_r${comment.id}`;
  (state.reviewComments[number] ||= []).push(comment);
  if (thread) thread.comments.push(comment.id);
  else if (!rest.in_reply_to_id) {
    (state.threads[number] ||= []).push({ id: `THREAD_${comment.id}`, pull: number, isResolved: false, path: rest.path, line: rest.line, comments: [comment.id] });
  }
  save();
  return comment;
}
function serve() {
  assert.equal(args[0], 'api', 'Only gh api is allowed');
  const version = flag('-H');
  assert.ok(['X-GitHub-Api-Version: 2026-03-10', 'X-GitHub-Api-Version: 2022-11-28'].includes(version));
  if (body !== undefined) assert.equal(flag('--input'), '-');
  const failure = state.failures?.find(f => endpoint.includes(f.endpoint) && (!f.method || f.method === method));
  if (failure) {
    if (failure.kind === 'graphql') return output({ errors: [{ message: 'sandbox GraphQL failure' }] });
    if (failure.kind === 'json') return process.stdout.write('not JSON');
    throw new Error(`HTTP ${failure.code || 503}: sandbox API failure`);
  }
  if (endpoint === 'graphql' && state.graphqlUnavailable) throw new Error('gh: GitHub GraphQL is not available from Claude Code sessions; use the REST API (HTTP 403)');
  if (endpoint === 'graphql') {
    assert.equal(method, 'POST');
    const { query, variables: v } = body;
    if (query.includes('addPullRequestReviewThreadReply')) {
      const thread = findThread(v.thread);
      assert.equal(typeof v.body, 'string');
      const comment = addReviewComment(thread.pull, { body: v.body, in_reply_to_id: thread.comments[0], path: thread.path, thread: thread });
      return output({ data: { addPullRequestReviewThreadReply: { comment: { id: `C_${comment.id}`, databaseId: comment.id } } } });
    }
    if (query.includes('resolveReviewThread')) {
      const thread = findThread(v.thread);
      thread.isResolved = true;
      save();
      return output({ data: { resolveReviewThread: { thread: { id: thread.id, isResolved: true } } } });
    }
    if (query.includes('reviewThreads')) {
      assert.equal(v.owner, 'gaydevs');
      assert.equal(v.name, 'gaydevs-platform');
      const all = (state.threads?.[v.number] || []);
      const start = Number(v.after || 0);
      const nodes = all.slice(start, start + 100).map(thread => ({
        id: thread.id, isResolved: thread.isResolved, path: thread.path, line: thread.line ?? null,
        comments: { nodes: thread.comments.map(id => {
          const comment = state.reviewComments[thread.pull].find(item => item.id === id);
          return { databaseId: comment.id, body: comment.body, author: { login: comment.user.login } };
        }) },
      }));
      const next = start + 100;
      return output({ data: { repository: { pullRequest: { reviewThreads: { pageInfo: { hasNextPage: next < all.length, endCursor: String(next) }, nodes } } } } });
    }
    if (query.includes('projectItems')) {
      assert.deepEqual(v, { issue: v.issue });
      const issue = Object.values(state.issues).find(i => i.node_id === v.issue);
      assert.ok(issue, 'unknown Issue node');
      const item = state.items[v.issue];
      const nodes = item ? [{ id: item.id, project: { id: state.project.id }, fieldValues: { nodes: [
        { name: item.status, field: { id: 'STATUS', name: 'Status' } },
      ] } }] : [];
      return output({ data: { node: { projectItems: { nodes } } } });
    }
    if (query.startsWith('query(')) {
      assert.deepEqual(v, { org: 'gaydevs', number: 1 });
      return output({ data: { organization: { projectV2: state.project } } });
    }
    if (query.includes('addProjectV2ItemById')) {
      assert.equal(v.project, state.project.id);
      assert.ok(Object.values(state.issues).some(i => i.node_id === v.issue));
      state.items[v.issue] ||= { id: `ITEM_${v.issue}`, status: null };
      save();
      return output({ data: { addProjectV2ItemById: { item: { id: state.items[v.issue].id } } } });
    }
    if (query.includes('updateProjectV2ItemFieldValue')) {
      assert.equal(v.project, state.project.id);
      const field = state.project.fields.nodes.find(f => f.id === v.field);
      assert.ok(field, 'unknown Project field');
      const option = field.options.find(o => o.id === v.option);
      assert.ok(option, 'unknown Status option');
      const item = Object.values(state.items).find(i => i.id === v.item);
      assert.ok(item, 'unknown Project item');
      item.status = option.name;
      save();
      return output({ data: { updateProjectV2ItemFieldValue: { projectV2Item: { id: item.id } } } });
    }
    throw new Error('Unexpected GraphQL operation');
  }
  if (endpoint === 'repos/gaydevs/gaydevs-platform') {
    assert.equal(method, 'GET');
    return output({ id: 123 });
  }
  if (endpoint === 'repos/gaydevs/incorrect') {
    assert.equal(method, 'GET');
    return output({ id: 456 });
  }
  if (endpoint === 'user') {
    assert.equal(method, 'GET');
    return output({ login: 'sandbox-bot' });
  }
  // develop and the PRs' base commits are snapshots of the same branch: the spec folders a
  // fixture puts in either one (baseSpecs, or files under a PR's base sha) are in both.
  const specsRef = endpoint.match(/^repos\/gaydevs\/gaydevs-platform\/contents\/specs\?ref=(.+)$/)?.[1];
  const baseRefs = new Set(Object.values(state.pulls || {}).map(pull => pull.base?.sha).filter(Boolean));
  // A fixture can give a ref its own list, to tell develop's tip from a PR's base commit.
  if (specsRef && state.specsByRef?.[specsRef]) return output(state.specsByRef[specsRef].map(name => ({ name, type: 'dir', sha: 'tree' })));
  if (specsRef === 'develop' || baseRefs.has(specsRef)) {
    assert.equal(method, 'GET');
    const names = new Set(state.baseSpecs || []);
    for (const key of Object.keys(state.contents)) {
      const match = /^([^:]+):specs\/([^/]+)\//.exec(key);
      if (match && baseRefs.has(match[1])) names.add(match[2]);
    }
    return output([...names].sort((a, b) => a.localeCompare(b)).map(name => ({ name, type: 'dir', sha: 'tree' })));
  }
  const pullMatch = endpoint.match(/^repos\/gaydevs\/gaydevs-platform\/pulls(?:\/(\d+))?(.*)$/);
  if (pullMatch) {
    const number = pullMatch[1] ? Number(pullMatch[1]) : null;
    const suffix = pullMatch[2];
    if (number) {
      const pull = state.pulls[number];
      assert.ok(pull, `Missing fixture PR ${number}`);
      if (method === 'GET' && !suffix) return output(version.endsWith('2022-11-28') ? (state.legacyPulls?.[number] || pull) : pull);
      if (method === 'GET' && suffix === '/files?per_page=100') return output(pages(state.pullFiles[number] || []));
      if (method === 'GET' && suffix === '/commits?per_page=100') return output(pages(state.pullCommits?.[number] || []));
      if (method === 'GET' && suffix === '/comments?per_page=100') return output(pages(state.reviewComments[number] || []));
      if (method === 'GET' && suffix === '/ccr/review_threads') {
        return output((state.threads?.[number] || []).map(thread => ({ resolved: thread.isResolved, outdated: false, path: thread.path, line: thread.line ?? null, comment_ids: thread.comments })));
      }
      // The REST route to resolve lives under ccr/; replying is the ordinary GitHub route.
      const resolving = suffix.match(/^\/ccr\/comments\/(\d+)\/resolve$/);
      const replying = suffix.match(/^\/comments\/(\d+)\/replies$/);
      if (method === 'POST' && (resolving || replying)) {
        const commentId = Number((resolving || replying)[1]);
        const thread = Object.values(state.threads || {}).flat().find(item => item.comments[0] === commentId);
        assert.ok(thread, `unknown review comment ${commentId}`);
        if (resolving) { thread.isResolved = true; save(); return output(null); }
        assert.equal(typeof body.body, 'string');
        return output(addReviewComment(number, { body: body.body, in_reply_to_id: thread.comments[0], path: thread.path, thread }));
      }
      if (method === 'POST' && suffix === '/comments') {
        assert.equal(body.subject_type, 'file', 'only a file-level comment goes here');
        assert.equal(body.commit_id, pull.head.sha, 'comment must target the PR head');
        assert.equal(pull.state, 'open', 'PR is not open');
        assert.equal(typeof body.body, 'string');
        assert.equal(body.line, undefined);
        assert.ok((state.pullFiles[number] || []).some(candidate => candidate.filename === body.path), `comment on a file outside the PR: ${body.path}`);
        const comment = addReviewComment(number, { body: body.body, path: body.path, subject_type: 'file', commit_id: body.commit_id });
        return output(comment);
      }
      if (method === 'POST' && suffix === '/reviews') {
        assert.equal(body.event, 'COMMENT', 'a review may only be a COMMENT');
        assert.equal(body.commit_id, pull.head.sha, 'review must target the PR head');
        assert.equal(pull.state, 'open', 'PR is not open');
        assert.ok(Array.isArray(body.comments));
        const files = state.pullFiles[number] || [];
        const review = { id: nextId(), user: { login: 'sandbox-bot' }, state: 'COMMENTED', body: body.body };
        for (const item of body.comments) {
          assert.equal(typeof item.body, 'string');
          const file = files.find(candidate => candidate.filename === item.path);
          assert.ok(file, `comment on a file outside the PR: ${item.path}`);
          // The batch endpoint has no subject_type: a comment needs a line (or position) in the diff.
          assert.equal(item.subject_type, undefined, 'a review comment on a file is not supported by POST /pulls/N/reviews');
          assert.equal(item.side, 'RIGHT');
          assert.ok(visibleLines(file.patch).has(item.line), `line ${item.line} of ${item.path} is not in the diff`);
          if (item.start_line !== undefined) assert.ok(visibleLines(file.patch).has(item.start_line), 'start_line is not in the diff');
          addReviewComment(number, { ...item, pull_request_review_id: review.id });
        }
        (state.reviews[number] ||= []).push(review);
        save();
        return output(review);
      }
    } else if (method === 'GET') {
      const params = new URLSearchParams(suffix.replace(/^\?/, ''));
      const base = params.get('base');
      const prState = params.get('state') || 'open';
      const pulls = version.endsWith('2022-11-28') ? { ...state.pulls, ...state.legacyPulls } : state.pulls;
      const values = Object.values(pulls).filter(pr => (!base || pr.base?.ref === base) && (prState === 'all' || pr.state === prState));
      return output(pages(values));
    } else if (method === 'POST' && !suffix) {
      assert.equal(body.base, 'develop');
      assert.equal(typeof body.title, 'string');
      assert.equal(typeof body.head, 'string');
      assert.equal(typeof body.body, 'string');
      const prNumber = Math.max(100, ...Object.keys(state.pulls).map(Number)) + 1;
      const pull = {
        number: prNumber, state: 'open', merged: false, merged_at: null, merge_commit_sha: null,
        base: { ref: body.base, sha: `base-${prNumber}` },
        head: { ref: body.head, sha: `head-${prNumber}` },
        title: body.title, body: body.body,
        html_url: `https://github.com/gaydevs/gaydevs-platform/pull/${prNumber}`,
      };
      state.pulls[prNumber] = pull;
      save();
      return output(pull);
    }
    throw new Error(`Unexpected pull endpoint: ${method} ${endpoint}`);
  }
  if (endpoint === 'repos/gaydevs/gaydevs-platform/merges') {
    assert.equal(method, 'POST');
    assert.equal(body.base, 'develop');
    assert.equal(typeof body.head, 'string');
    assert.equal(typeof body.commit_message, 'string');
    // Stands for a Status change made by someone else while release-sync is running.
    if (state.itemsAfterMerge) { Object.assign(state.items, state.itemsAfterMerge); save(); }
    return output({ sha: `sync-${body.head}` });
  }
  const contentsMatch = endpoint.match(/^repos\/gaydevs\/gaydevs-platform\/contents\/([^?]+)\?ref=(.+)$/);
  if (contentsMatch) {
    assert.equal(method, 'GET');
    const key = `${contentsMatch[2]}:${decodeURIComponent(contentsMatch[1])}`;
    if (!(key in state.contents)) {
      const prefix = `${key}/`;
      const entries = new Map();
      for (const name of Object.keys(state.contents).filter(name => name.startsWith(prefix))) {
        const [first, ...rest] = name.slice(prefix.length).split('/');
        entries.set(first, rest.length ? 'dir' : 'file');
      }
      if (entries.size) return output([...entries].map(([name, type]) => ({ type, name, sha: type === 'file' ? crypto.createHash('sha256').update(state.contents[`${prefix}${name}`]).digest('hex') : 'tree' })));
      throw new Error(`gh: Not Found (HTTP 404) ${key}`);
    }
    const sha = crypto.createHash('sha256').update(state.contents[key]).digest('hex');
    // GitHub leaves out the content of a file above 1 MB; the fixture marks such files.
    if ((state.largeFiles || []).includes(key)) return output({ type: 'file', encoding: 'none', content: '', sha });
    return output({ type: 'file', encoding: 'base64', content: Buffer.from(state.contents[key]).toString('base64'), sha });
  }
  const blobMatch = endpoint.match(/^repos\/gaydevs\/gaydevs-platform\/git\/blobs\/([0-9a-f]+)$/);
  if (blobMatch) {
    assert.equal(method, 'GET');
    const text = Object.values(state.contents).find(value => crypto.createHash('sha256').update(value).digest('hex') === blobMatch[1]);
    if (text === undefined) throw new Error('gh: Not Found (HTTP 404) blob');
    return output({ sha: blobMatch[1], encoding: 'base64', content: Buffer.from(text).toString('base64') });
  }
  // GitHub lists the commits that touched the path; the fixture answers every commit of the PR
  // with that head, which is a superset.
  const touching = endpoint.match(/^repos\/gaydevs\/gaydevs-platform\/commits\?sha=([^&]+)&path=([^&]+)&per_page=100$/);
  if (touching) {
    assert.equal(method, 'GET');
    const pull = Object.values(state.pulls).find(item => item.head?.sha === decodeURIComponent(touching[1]));
    // A commit with declared paths (state.commitPaths) is listed only for a path it touched,
    // as GitHub does; one without them is listed for every path.
    const wanted = decodeURIComponent(touching[2]);
    const touches = commit => !state.commitPaths?.[commit.sha] || state.commitPaths[commit.sha].some(file => file === wanted || file.startsWith(`${wanted}/`));
    return output(pages((state.pullCommits?.[pull?.number] || []).filter(touches)));
  }
  const checksMatch = endpoint.match(/^repos\/gaydevs\/gaydevs-platform\/commits\/([^/]+)\/check-runs\?per_page=100$/);
  if (checksMatch) {
    assert.equal(method, 'GET');
    const runs = state.checkRuns[checksMatch[1]] || [];
    const page = { total_count: runs.length, check_runs: runs };
    return output(args.includes('--paginate') ? (args.includes('--slurp') ? [page] : page) : page);
  }
  const commentEdit = endpoint.match(/^repos\/gaydevs\/gaydevs-platform\/issues\/comments\/(\d+)$/);
  if (commentEdit) {
    assert.equal(method, 'PATCH');
    assert.equal(typeof body.body, 'string');
    const id = Number(commentEdit[1]);
    const found = Object.values(state.comments).flat().find(item => item.id === id);
    assert.ok(found, `unknown comment ${id}`);
    found.body = body.body;
    save();
    return output(found);
  }
  // Branches of the repository (REQ-049): state.branches is a list of { name, commit: { sha } }.
  const branchList = endpoint.match(/^repos\/gaydevs\/gaydevs-platform\/branches\?(.*)$/);
  if (branchList) {
    assert.equal(method, 'GET');
    const params = new URLSearchParams(branchList[1]);
    const page = Number(params.get('page') || 1);
    const perPage = Number(params.get('per_page') || 30);
    assert.ok(Number.isInteger(page) && page > 0 && Number.isInteger(perPage) && perPage > 0 && perPage <= 100, 'invalid branches paging');
    state.branchPages = [...(state.branchPages || []), page];
    save();
    return output((state.branches || []).slice((page - 1) * perPage, page * perPage));
  }
  const commitInfo = endpoint.match(/^repos\/gaydevs\/gaydevs-platform\/commits\/([0-9a-f]{40})$/);
  if (commitInfo) {
    assert.equal(method, 'GET');
    const value = (state.commitInfo || {})[commitInfo[1]];
    assert.ok(value, `Missing fixture commit ${commitInfo[1]}`);
    return output(value);
  }
  // Tree of a commit (REQ-052): state.trees[ref] is { tree: [{ path, type, sha }], truncated }.
  const treeMatch = endpoint.match(/^repos\/gaydevs\/gaydevs-platform\/git\/trees\/([^?]+)\?recursive=1$/);
  if (treeMatch) {
    assert.equal(method, 'GET');
    const value = (state.trees || {})[treeMatch[1]];
    assert.ok(value, `Missing fixture tree ${treeMatch[1]}`);
    return output({ sha: treeMatch[1], tree: value.tree, truncated: value.truncated === true });
  }
  const compareMatch = endpoint.match(/^repos\/gaydevs\/gaydevs-platform\/compare\/([^?]+)(?:\?(.*))?$/);
  if (compareMatch) {
    assert.equal(method, 'GET');
    const [base, head] = compareMatch[1].split('...');
    const key = `${base}...${head}`;
    // `develop...branch` (REQ-050): not in develop unless state.integrated lists it, or a fixture says otherwise.
    const inDevelop = base === 'develop' && (state.integrated || []).includes(head);
    const value = state.compares[key] || (base === 'develop'
      ? { status: inDevelop ? 'behind' : 'diverged', ahead_by: inDevelop ? 0 : 1, total_commits: 0, commits: [], files: [] } : undefined);
    assert.ok(value, `Missing fixture compare ${key}`);
    const params = new URLSearchParams(compareMatch[2] || '');
    if (params.has('page') || params.has('per_page')) {
      const page = Number(params.get('page') || 1);
      const perPage = Number(params.get('per_page') || 30);
      assert.ok(Number.isInteger(page) && page > 0, 'invalid compare page');
      assert.ok(Number.isInteger(perPage) && perPage > 0 && perPage <= 100, 'invalid compare per_page');
      const commits = value.commits || [];
      return output({
        ...value,
        total_commits: value.total_commits ?? commits.length,
        commits: commits.slice((page - 1) * perPage, page * perPage),
      });
    }
    return output(value);
  }
  const match = endpoint.match(/^repos\/gaydevs\/gaydevs-platform\/issues\/(\d+)(.*)$/);
  assert.ok(match, `Unexpected endpoint: ${endpoint}`);
  const number = Number(match[1]);
  const suffix = match[2];
  const issue = state.issues[number] || (suffix.startsWith('/comments') && state.pulls[number] ? { number } : undefined);
  assert.ok(issue, `Missing fixture Issue ${number}`);
  if (!suffix) {
    if (method === 'GET') return output(issue);
    if (method === 'PATCH') {
      assert.ok(['not_planned', 'completed'].includes(body.state_reason));
      assert.deepEqual(body, { state: 'closed', state_reason: body.state_reason });
      issue.state = 'closed';
      issue.state_reason = body.state_reason;
      save(); return output(issue);
    }
  }
  if (method === 'GET') {
    if (suffix === '/comments?per_page=100') return output(pages(state.comments[number] || []));
    if (suffix === '/issue-field-values?per_page=100') return output(pages(state.fields[number] || []));
    if (suffix === '/dependencies/blocked_by?per_page=100') return output(pages((state.dependencies[number] || []).map(n => state.issues[n])));
    if (suffix === '/dependencies/blocking?per_page=100') return output(pages(Object.entries(state.dependencies).filter(([, ns]) => ns.includes(number)).map(([n]) => state.issues[n])));
  }
  if (method === 'POST' && suffix === '/comments') {
    assert.equal(typeof body.body, 'string');
    if (state.pulls[number]) assert.equal(state.pulls[number].state, 'open', 'PR is not open');
    const id = nextId();
    // Like GitHub, the creation date is set once and an edit never changes it; one second per id keeps the order readable.
    const comment = { id, body: body.body, user: { login: 'sandbox-bot' }, author_association: 'OWNER', created_at: new Date(Date.UTC(2026, 0, 1) + id * 1000).toISOString() };
    (state.comments[number] ||= []).push(comment);
    save(); return output(comment);
  }
  if (method === 'POST' && suffix === '/issue-field-values') {
    assert.equal(body.issue_field_values.length, 1);
    assert.equal(body.issue_field_values[0].field_id, 99);
    assert.ok(['High', 'Medium', 'Low'].includes(body.issue_field_values[0].value));
    state.fields[number] = [{ issue_field_name: 'Priority', single_select_option: { name: body.issue_field_values[0].value } }];
    save(); return output(state.fields[number]);
  }
  if (method === 'POST' && suffix === '/dependencies/blocked_by') {
    const blocker = Object.values(state.issues).find(i => i.id === body.issue_id);
    assert.ok(blocker, 'Use native Issue id, not number');
    const list = state.dependencies[number] ||= [];
    if (!list.includes(blocker.number)) list.push(blocker.number);
    save(); return output(blocker);
  }
  if (method === 'DELETE' && /^\/dependencies\/blocked_by\/\d+$/.test(suffix)) {
    assert.equal(body, undefined);
    const id = Number(suffix.split('/').at(-1));
    state.dependencies[number] = (state.dependencies[number] || []).filter(n => state.issues[n].id !== id);
    save(); return output();
  }
  throw new Error(`Unexpected method/endpoint: ${method} ${endpoint}`);
}
try { serve(); } catch (error) { console.error(`FAKE GH: ${error.message}`); process.exitCode = 1; }
