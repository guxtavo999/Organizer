// Testa tools/sync.ps1 em repositorios temporarios. Precisa do PowerShell
// (powershell.exe no Windows, pwsh nos demais); sem ele, os testes sao pulados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'sync.ps1');
const PS = ['powershell', 'pwsh'].find(
  (exe) => spawnSync(exe, ['-NoProfile', '-Command', 'exit 0']).status === 0,
);
const opts = { skip: PS ? false : 'PowerShell nao encontrado' };

const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();

let clock = 1700000000;
function commit(cwd, file, text, email = 'antigo@exemplo.test') {
  writeFileSync(join(cwd, file), text);
  git(cwd, 'add', file);
  git(cwd, 'config', 'user.name', 'Teste');
  git(cwd, 'config', 'user.email', email);
  execFileSync('git', ['-c', 'commit.gpgsign=false', 'commit', '-qm', `muda ${file}`], {
    cwd, env: { ...process.env, GIT_AUTHOR_DATE: `${++clock} +0000`, GIT_COMMITTER_DATE: `${clock} +0000` },
  });
  return git(cwd, 'rev-parse', 'HEAD');
}

// Refaz todos os commits com outro e-mail (mesmos arquivos, hashes novos), como em 25/12.
function rewrite(cwd) {
  let parent = null;
  for (const c of git(cwd, 'rev-list', '--reverse', 'HEAD').split('\n')) {
    const date = `${git(cwd, 'show', '-s', '--format=%at', c)} +0000`;
    parent = execFileSync('git', ['commit-tree', `${c}^{tree}`, ...(parent ? ['-p', parent] : []), '-m', git(cwd, 'show', '-s', '--format=%s', c)], {
      cwd, encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 'Teste', GIT_COMMITTER_NAME: 'Teste', GIT_AUTHOR_EMAIL: 'novo@exemplo.test', GIT_COMMITTER_EMAIL: 'novo@exemplo.test', GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
    }).trim();
  }
  git(cwd, 'reset', '--hard', '-q', parent);
  git(cwd, 'push', '-qf', 'origin', 'main');
}

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'sync-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const remote = join(dir, 'remote.git');
  const dev = join(dir, 'dev');
  const pc = join(dir, 'pc com espaco');
  git(dir, 'init', '-q', '--bare', '-b', 'main', remote);
  git(dir, 'init', '-q', '-b', 'main', dev);
  git(dev, 'remote', 'add', 'origin', remote);
  commit(dev, 'a.txt', 'a1');
  commit(dev, 'b.txt', 'b1');
  commit(dev, 'a.txt', 'a2');
  git(dev, 'push', '-qu', 'origin', 'main');
  git(dir, 'clone', '-q', remote, pc);
  return { dir, dev, pc };
}

function sync(dir, pc) {
  // Copia fora do repositorio: e assim que um computador preso roda a versao nova.
  const copy = join(dir, 'fora');
  mkdirSync(copy, { recursive: true });
  copyFileSync(SCRIPT, join(copy, 'sync.ps1'));
  const r = spawnSync(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(copy, 'sync.ps1'), '-Repo', pc], { encoding: 'utf8' });
  const logFile = join(pc, '.git', 'auto-sync.log');
  return { code: r.status, log: existsSync(logFile) ? readFileSync(logFile, 'utf8') : '', out: r.stdout + r.stderr };
}
const head = (cwd) => git(cwd, 'rev-parse', 'HEAD');
const read = (cwd, f) => readFileSync(join(cwd, f), 'utf8');

test('atualizacao normal avanca ate o GitHub', opts, (t) => {
  const { dir, dev, pc } = setup(t);
  commit(dev, 'c.txt', 'c1');
  git(dev, 'push', '-q');
  assert.equal(sync(dir, pc).code, 0);
  assert.equal(head(pc), head(dev));
});

test('historico refeito: destrava e recebe as novidades', opts, (t) => {
  const { dir, dev, pc } = setup(t);
  rewrite(dev);
  commit(dev, 'c.txt', 'c1', 'novo@exemplo.test');
  git(dev, 'push', '-q');
  const r = sync(dir, pc);
  assert.equal(r.code, 0, r.out);
  assert.equal(head(pc), head(dev));
  assert.equal(read(pc, 'c.txt'), 'c1');
  assert.equal(git(pc, 'status', '--porcelain'), '');
});

test('historico refeito: computador atrasado tambem destrava', opts, (t) => {
  const { dir, dev, pc } = setup(t);
  commit(dev, 'b.txt', 'b2');
  rewrite(dev);
  assert.equal(sync(dir, pc).code, 0);
  assert.equal(head(pc), head(dev));
  assert.equal(read(pc, 'b.txt'), 'b2');
});

test('historico refeito: preserva mudancas nao commitadas, preparadas e arquivos novos', opts, (t) => {
  const { dir, dev, pc } = setup(t);
  rewrite(dev);
  commit(dev, 'c.txt', 'c1', 'novo@exemplo.test');
  git(dev, 'push', '-q');
  writeFileSync(join(pc, 'a.txt'), 'preparado');
  git(pc, 'add', 'a.txt');
  writeFileSync(join(pc, 'a.txt'), 'editado');
  writeFileSync(join(pc, 'novo.txt'), 'novo');
  sync(dir, pc);
  assert.equal(read(pc, 'a.txt'), 'editado');
  assert.equal(git(pc, 'show', ':a.txt'), 'preparado');
  assert.equal(read(pc, 'novo.txt'), 'novo');
});

test('historico refeito: mudanca local que conflita fica intacta', opts, (t) => {
  const { dir, dev, pc } = setup(t);
  rewrite(dev);
  commit(dev, 'a.txt', 'a3', 'novo@exemplo.test');
  git(dev, 'push', '-q');
  writeFileSync(join(pc, 'a.txt'), 'editado');
  const r = sync(dir, pc);
  assert.equal(r.code, 1);
  assert.equal(read(pc, 'a.txt'), 'editado');
  assert.match(r.log, /nao commitadas/);
});

test('historico refeito: commit local real nao e tocado e o comando sugerido funciona', opts, (t) => {
  const { dir, dev, pc } = setup(t);
  rewrite(dev);
  const local = commit(pc, 'local.txt', 'so aqui');
  const r = sync(dir, pc);
  assert.equal(r.code, 1);
  assert.equal(head(pc), local);
  assert.doesNotMatch(r.log, /git pull/);
  const cmd = r.log.match(/'git (rebase --onto \S+ \S+)'/);
  assert.ok(cmd, r.log);
  git(pc, ...cmd[1].split(' '));
  assert.equal(git(pc, 'rev-parse', 'HEAD~1'), head(dev));
  assert.equal(read(pc, 'local.txt'), 'so aqui');
});

test('commit local comum, sem historico refeito, nao e tocado', opts, (t) => {
  const { dir, dev, pc } = setup(t);
  commit(dev, 'c.txt', 'c1');
  git(dev, 'push', '-q');
  const local = commit(pc, 'local.txt', 'so aqui');
  const r = sync(dir, pc);
  assert.equal(r.code, 1);
  assert.equal(head(pc), local);
  assert.match(r.log, /git pull/);
});
