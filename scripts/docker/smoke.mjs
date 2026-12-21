// Smoke test do ambiente Docker de desenvolvimento (backend + frontend).
//
//   node scripts/docker/smoke.mjs            # sobe o ambiente, testa e derruba
//   node scripts/docker/smoke.mjs --mysql    # inclui o profile mysql
//   node scripts/docker/smoke.mjs --keep     # não derruba o ambiente no fim
//
// Usa um projeto Compose próprio (gaydevs-smoke) e portas diferentes das padrão, então pode rodar
// ao lado de um `docker compose up` em uso. Exige Docker com Compose 2.20+ e Node 20+; não é
// executado no CI. A porta 9003 do host precisa estar livre (o teste do Xdebug escuta nela).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = new Set(process.argv.slice(2));
const withMysql = args.has('--mysql');
const keep = args.has('--keep');

const ports = { api: 18000, frontend: 15173, mailpit: 18025, mysql: 13306, adminer: 38080, links: 38088, xdebug: 9003 };
const lanHost = 'smoke.test';
const project = 'gaydevs-smoke';
const env = {
  ...process.env,
  // Não herdar do shell: estes valores apontariam o smoke para outro ambiente.
  VITE_API_PROXY_TARGET: 'http://app:8000',
  XDEBUG_PORT: String(ports.xdebug),
  API_PORT: String(ports.api),
  FRONTEND_PORT: String(ports.frontend),
  MAILPIT_PORT: String(ports.mailpit),
  MYSQL_PORT: String(ports.mysql),
  ADMINER_PORT: String(ports.adminer),
  LINKS_PORT: String(ports.links),
  LAN_HOSTS: lanHost,
  // SQLite próprio dentro do contêiner: o bind mount de backend/ é compartilhado com o ambiente em uso,
  // e dois servidores no mesmo arquivo travam o banco ("database is locked"). O arquivo fica em
  // backend/database (ignorado pelo Git) e é removido no fim.
  SQLITE_DATABASE: '/app/database/gaydevs-smoke.sqlite',
  ...(typeof process.getuid === 'function' ? { HOST_UID: String(process.getuid()), HOST_GID: String(process.getgid()) } : {}),
};

// Caminho absoluto do Docker, em diretórios fixos, em vez de depender do PATH.
const dockerBin = ['/usr/bin/docker', '/usr/local/bin/docker'].find(candidate => existsSync(candidate));
if (!dockerBin) throw new Error('docker não encontrado em /usr/bin nem em /usr/local/bin');

function docker(argv, { allowFailure = false } = {}) {
  const result = spawnSync(dockerBin, ['compose', '-p', project, ...argv], { cwd: root, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) {
    throw new Error(`docker compose ${argv.join(' ')} falhou (${result.status}):\n${result.stderr}${result.stdout}`);
  }
  return result;
}

async function waitFor(description, probe, timeoutMs = 120_000, intervalMs = 2_000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    try {
      const value = await probe();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await new Promise(resolve => setTimeout(resolve, intervalMs));
  }
  throw new Error(`Tempo esgotado esperando: ${description}${last ? ` (${last.message})` : ''}`);
}

// http.request deixa definir o cabeçalho Host, que o fetch proíbe.
function request(port, { method = 'GET', pathname = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1',
      port,
      method,
      path: pathname,
      headers: { ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}), ...headers },
      timeout: 15_000,
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => req.destroy(new Error(`timeout em ${method} ${pathname}`)));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

const json = response => JSON.parse(response.body);

before(async () => {
  const version = spawnSync(dockerBin, ['compose', 'version'], { encoding: 'utf8' });
  assert.equal(version.status, 0, 'docker compose não está disponível');
  const subcommand = withMysql ? ['--profile', 'mysql', 'up', '-d', '--build'] : ['up', '-d', '--build'];
  docker(subcommand);
  await waitFor('API respondendo /ping', async () => (await request(ports.api, { pathname: '/ping' })).body === 'pong', 300_000);
  await waitFor('frontend respondendo', async () => (await request(ports.frontend, { pathname: '/gaydevs/platform/' })).status === 200, 300_000);
});

let cleaned = false;
function cleanup() {
  if (cleaned) return;
  cleaned = true;
  if (keep) {
    console.log(`Ambiente mantido (projeto ${project}). Para derrubar: docker compose -p ${project} down -v`);
    return;
  }
  docker(['--profile', 'mysql', '--profile', 'scheduler', 'down', '-v'], { allowFailure: true });
  rmSync(path.join(root, 'backend/database/gaydevs-smoke.sqlite'), { force: true });
}
after(cleanup);
// Ctrl+C ou kill não executam o `after`; o mesmo cleanup (idempotente, respeita --keep) roda aqui.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    cleanup();
    process.exit(130);
  });
}

test('a API responde direto e pelo proxy do Vite', async () => {
  assert.equal((await request(ports.api, { pathname: '/ping' })).body, 'pong');
  assert.equal((await request(ports.frontend, { pathname: '/gaydevs/api/ping' })).body, 'pong');
  assert.equal((await request(ports.frontend, { pathname: '/gaydevs/platform/' })).status, 200);
});

test('o Vite recusa hosts desconhecidos e aceita os de LAN_HOSTS', async () => {
  const blocked = await request(ports.frontend, { pathname: '/gaydevs/platform/', headers: { Host: 'desconhecido.test:5173' } });
  assert.equal(blocked.status, 403);
  const allowed = await request(ports.frontend, { pathname: '/gaydevs/platform/', headers: { Host: `${lanHost}:5173` } });
  assert.equal(allowed.status, 200);
});

test('o contêiner do backend tem PHP 8.3 e as extensões exigidas pela hospedagem', () => {
  const version = docker(['exec', '-T', 'app', 'php', '-r', 'echo PHP_VERSION;']).stdout;
  assert.match(version, /^8\.3\./);
  const modules = new Set(docker(['exec', '-T', 'app', 'php', '-m']).stdout.toLowerCase().split('\n').map(line => line.trim()));
  const required = ['ctype', 'curl', 'dom', 'fileinfo', 'filter', 'hash', 'intl', 'mbstring', 'openssl', 'pdo', 'pdo_mysql', 'pdo_sqlite', 'session', 'sodium', 'tokenizer', 'xml', 'zip', 'xdebug'];
  const missing = required.filter(name => !modules.has(name));
  assert.deepEqual(missing, []);
});

test('o banco foi migrado e populado (SQLite por padrão)', async () => {
  const users = json(await request(ports.api, { pathname: '/users?q=a' }));
  assert.ok(Array.isArray(users) && users.length > 0, 'nenhum usuário de desenvolvimento encontrado');
  if (!withMysql) assert.match(docker(['logs', 'app']).stdout + docker(['logs', 'app']).stderr, /Banco: SQLite/);
});

test('o OTP chega ao Mailpit e pode ser verificado, acessando por um nome de máquina de LAN_HOSTS', async () => {
  const origin = `http://${lanHost}:${ports.frontend}`;
  const base = { Host: `${lanHost}:${ports.frontend}`, Origin: origin, Referer: `${origin}/`, Accept: 'application/json' };
  const jar = new Map();
  const remember = response => {
    for (const cookie of response.headers['set-cookie'] ?? []) {
      const [pair] = cookie.split(';');
      const index = pair.indexOf('=');
      jar.set(pair.slice(0, index), pair.slice(index + 1));
    }
  };
  const headers = () => ({ ...base, Cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '), 'X-XSRF-TOKEN': decodeURIComponent(jar.get('XSRF-TOKEN') ?? '') });

  const csrf = await request(ports.frontend, { pathname: '/gaydevs/api/sanctum/csrf-cookie', headers: base });
  assert.equal(csrf.status, 204);
  remember(csrf);

  const users = json(await request(ports.frontend, { pathname: '/gaydevs/api/users?q=a', headers: base }));
  const issued = await request(ports.frontend, { method: 'POST', pathname: '/gaydevs/api/auth/otp', headers: headers(), body: { user_id: users[0].id } });
  assert.equal(issued.status, 202, issued.body);
  remember(issued);
  const { otp_request_id: otpRequestId } = json(issued);

  const message = await waitFor('e-mail com o código no Mailpit', async () => {
    const list = json(await request(ports.mailpit, { pathname: '/api/v1/messages' }));
    return list.messages?.find(item => /código/i.test(item.Subject));
  }, 30_000, 1_000);
  const code = message.Subject.match(/(\d{4,8})\s*$/)?.[1];
  assert.ok(code, `código não encontrado no assunto: ${message.Subject}`);

  const verified = await request(ports.frontend, { method: 'POST', pathname: '/gaydevs/api/auth/verify', headers: headers(), body: { otp_request_id: otpRequestId, code } });
  assert.ok(verified.status >= 200 && verified.status < 300, `verificação do OTP falhou: ${verified.status} ${verified.body}`);
});

test('a interface do Mailpit responde', async () => {
  assert.equal((await request(ports.mailpit, { pathname: '/' })).status, 200);
});

test('o Adminer e a página de endereços respondem com as portas do grupo', async () => {
  const adminer = await request(ports.adminer, { pathname: '/?sqlite=&username=&db=/app/database/database.sqlite' });
  assert.match(String(adminer.body), /Adminer/);
  const links = await request(ports.links, { pathname: '/' });
  assert.equal(links.status, 200);
  assert.match(String(links.body), new RegExp(`data-port="${ports.api}"`));
});

test('o Xdebug conecta ao IDE só com XDEBUG_TRIGGER e usa o caminho mapeado no launch.json', async () => {
  const launch = JSON.parse(readFileSync(path.join(root, '.vscode/launch.json'), 'utf8'));
  const configuration = launch.configurations.find(item => item.name === 'Listen for Xdebug (Docker)');
  assert.ok(configuration, 'perfil "Listen for Xdebug (Docker)" ausente');
  const [containerPath] = Object.keys(configuration.pathMappings);
  assert.equal(configuration.port, 9003);

  // Espera o evento, e não um prazo curto e fixo: com a máquina carregada, o `exec` e o PHP passam de 3 s.
  // Resolve quando o Xdebug se anuncia (`fileuri`) ou quando o comando termina; o limite é só uma salvaguarda.
  async function listen(argv, limitMs = 60_000) {
    let received = '';
    let announce;
    const announced = new Promise(resolve => { announce = resolve; });
    const sockets = new Set();
    const server = net.createServer(socket => {
      sockets.add(socket);
      socket.on('data', chunk => {
        received += chunk.toString('utf8');
        // Só com as aspas de fechamento: o anúncio pode chegar em vários pedaços.
        if (/fileuri="file:\/\/[^"]*"/.test(received)) announce();
      });
      socket.on('error', () => {});
    });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(9003, '0.0.0.0', resolve);
    });
    let timer;
    let child;
    try {
      // O comando precisa rodar sem bloquear este processo: o listener fica aqui e, com o Xdebug
      // conectado, o PHP espera a resposta do IDE (que nunca vem) até o `timeout` do contêiner.
      child = spawn(dockerBin, ['compose', '-p', project, ...argv], { cwd: root, env, stdio: 'ignore' });
      const exited = new Promise(resolve => child.once('close', resolve));
      const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`o comando não terminou em ${limitMs} ms`)), limitMs); });
      await Promise.race([announced, exited, limit]).catch(error => {
        child.kill();
        throw error;
      });
    } finally {
      clearTimeout(timer);
      for (const socket of sockets) socket.destroy();
      server.close();
    }
    return received;
  }

  const withTrigger = await listen(['exec', '-T', '-e', 'XDEBUG_TRIGGER=1', 'app', 'timeout', '5', 'php', '/app/artisan', '--version']);
  assert.match(withTrigger, /fileuri="file:\/\//, 'o Xdebug não conectou com XDEBUG_TRIGGER');
  assert.ok(withTrigger.includes(`fileuri="file://${containerPath}/`), `fileuri fora de ${containerPath}: ${withTrigger.slice(0, 300)}`);

  const withoutTrigger = await listen(['exec', '-T', 'app', 'timeout', '5', 'php', '/app/artisan', '--version']);
  assert.equal(withoutTrigger, '', 'o Xdebug conectou sem XDEBUG_TRIGGER');
});

test('os arquivos criados pelo contêiner pertencem ao usuário do host', { skip: typeof process.getuid !== 'function' }, () => {
  const items = ['backend/vendor', 'backend/.env', ...(withMysql ? [] : ['backend/database/gaydevs-smoke.sqlite'])];
  for (const item of items) {
    assert.equal(statSync(path.join(root, item)).uid, process.getuid(), `${item} não pertence ao usuário do host`);
  }
});

test('com o profile mysql, as migrations rodam no MySQL 8.4', { skip: !withMysql }, async () => {
  const logs = docker(['logs', 'app']);
  assert.match(logs.stdout + logs.stderr, /Banco: MySQL/);
  const query = docker(['exec', '-T', 'mysql', 'sh', '-c', 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -N -e "select count(*) from migrations" 2>/dev/null']);
  assert.ok(Number(query.stdout.trim()) > 0, `sem migrations no MySQL: ${query.stdout}`);
});
