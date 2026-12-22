// Testa as regras do banco da área de trabalho (banco.sql) contra um Supabase de verdade rodando no computador: quem é do
// time consegue, e quem não é (ou foi tirado) não consegue, nem com a chave pública. NUNCA rode no Supabase do time: ele
// cria e apaga pessoas e dados. Precisa do Docker e do Node 22 ou mais novo:
//   npx supabase init && npx supabase start          (mostra as chaves; as de baixo são as de todo Supabase local)
//   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f tools/workspace/banco.sql    (mostra o código do dono)
//   PUBLICA=sb_publishable_... SECRETA=sb_secret_... DONO=XXXX-XXXX-XXXX-XXXX node tools/workspace/testar-banco.js
'use strict';
const URL_ = process.env.API || 'http://127.0.0.1:54321', PUB = process.env.PUBLICA, SEC = process.env.SECRETA, DONO = process.env.DONO;
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(URL_ + '/')) { console.error('Só no Supabase local.'); process.exit(2); }
if (!PUB || !SEC || !DONO) { console.error('Faltam PUBLICA, SECRETA e DONO (ver o começo do arquivo).'); process.exit(2); }

let bad = 0, n = 0;
function ok(cond, what, extra) { n++; if (!cond) { bad++; console.log('FALHA  ' + what + (extra === undefined ? '' : '  ->  ' + JSON.stringify(extra).slice(0, 300))); } else if (process.env.TUDO) console.log('ok     ' + what); }
async function call(tok, method, path, body, head) {
  const raw = body instanceof Uint8Array;
  const r = await fetch(URL_ + path, { method, headers: { apikey: PUB, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), ...(body && !raw ? { 'Content-Type': 'application/json' } : {}), Prefer: 'return=representation', ...head }, body: body ? (raw ? body : JSON.stringify(body)) : undefined });
  const t = await r.text(); let d = null; try { d = JSON.parse(t); } catch (e) { d = t; }
  return { s: r.status, d };
}
const rest = (tok, m, p, b) => call(tok, m, '/rest/v1/' + p, b), rpc = (tok, f, b) => call(tok, 'POST', '/rest/v1/rpc/' + f, b || {});
async function person(name) {
  const email = name + '-' + Math.random().toString(36).slice(2) + '@teste.local', password = 'Senha-' + Math.random().toString(36).slice(2) + '9!';
  const made = await fetch(URL_ + '/auth/v1/admin/users', { method: 'POST', headers: { apikey: SEC, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { full_name: 'Nome falso' } }) }).then((r) => r.json());
  const s = await call(null, 'POST', '/auth/v1/token?grant_type=password', { email, password });
  if (!s.d.access_token) throw new Error('não consegui criar ' + name + ': ' + JSON.stringify(made).slice(0, 200));
  return { id: s.d.user.id, t: s.d.access_token };
}
const TABLES = ['members', 'invites', 'projects', 'goals', 'tasks', 'checks', 'refs', 'docs', 'doc_bodies', 'comments'];
const denied = (r) => r.s === 401 || r.s === 403;
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

(async () => {
  const [owner, ana, beto, stranger] = await Promise.all(['dono', 'ana', 'beto', 'estranho'].map(person));

  // o convite do dono, e a vez de cada um
  ok((await rpc(stranger.t, 'use_invite', { p_code: 'AAAA-BBBB-CCCC-DDDD' })).d === false, 'um código inventado não entra');
  ok((await rpc(owner.t, 'use_invite', { p_code: DONO.toLowerCase().replace(/-/g, ' ') })).d === true, 'o código do dono entra (mesmo em minúsculas e sem os traços)');
  ok((await rpc(stranger.t, 'use_invite', { p_code: DONO })).d === false, 'o código do dono não serve duas vezes');
  const code = (await rpc(owner.t, 'create_invite')).d;
  ok(/^([0-9A-F]{4}-){3}[0-9A-F]{4}$/.test(code), 'o dono cria um convite', code);
  const race = await Promise.all([ana, beto].map((p) => rpc(p.t, 'use_invite', { p_code: code })));
  ok(race.filter((r) => r.d === true).length === 1, 'duas pessoas no mesmo convite ao mesmo tempo: só uma entra', race.map((r) => r.d));
  const second = (await rpc(owner.t, 'create_invite')).d;
  for (const p of [ana, beto]) await rpc(p.t, 'use_invite', { p_code: second });
  ok((await rest(owner.t, 'GET', 'members?select=user_id')).d.length === 3, 'o time tem 3 pessoas');
  ok((await rpc(ana.t, 'enter')).d?.role === 'member', 'quem entrou por convite é membro');
  ok((await rpc(ana.t, 'enter')).d?.name === 'Sem nome', 'o nome não vem do perfil que a própria pessoa edita');
  ok((await rpc(stranger.t, 'enter')).d === null, 'quem não é do time não é ninguém');

  // o conteúdo, feito por um membro
  const proj = (await rest(ana.t, 'POST', 'projects', { name: 'Jogo', created_by: owner.id })).d[0];
  ok(proj?.created_by === ana.id, 'quem fez é quem está na sessão, mesmo que a página diga outro', proj);
  const goal = (await rest(ana.t, 'POST', 'goals', { project_id: proj.id, title: 'Meta' })).d[0];
  const task = (await rest(ana.t, 'POST', 'tasks', { project_id: proj.id, title: 'Tarefa', goal_id: goal.id })).d[0];
  const check = (await rest(ana.t, 'POST', 'checks', { task_id: task.id, title: 'Item' })).d[0];
  const doc = (await rest(ana.t, 'POST', 'docs', { project_id: proj.id, title: 'GDD' })).d[0];
  const comment = (await rest(ana.t, 'POST', 'comments', { task_id: task.id, body: 'Oi' })).d[0];
  ok(goal && task && check && doc && comment, 'um membro cria tudo');
  const done = (await rest(beto.t, 'PATCH', 'tasks?id=eq.' + task.id, { status: 'done', done_by: ana.id })).d[0];
  ok(done?.done_by === beto.id && done.done_at && done.created_by === ana.id, 'marcar como feita grava quem marcou', done);
  ok((await rest(ana.t, 'POST', 'refs', { project_id: proj.id, kind: 'link', url: 'javascript:alert(1)' })).s === 400, 'um link que não é http(s) não entra');
  ok((await rest(ana.t, 'POST', 'refs', { project_id: proj.id, kind: 'image', path: '../fora.webp' })).s === 400, 'um caminho de imagem fora do lugar não entra');

  // o que a página não saberia mostrar não entra
  for (const [what, tb, r] of [['um link vazio no projeto', 'projects', { name: 'x', links: [null] }], ['uma etiqueta vazia', 'refs', { project_id: proj.id, kind: 'note', tags: [null] }], ['uma etiqueta enorme', 'refs', { project_id: proj.id, kind: 'note', tags: ['x'.repeat(900)] }], ['uma posição infinita', 'tasks', { project_id: proj.id, title: 'x', position: 'Infinity' }], ['uma posição que não é número', 'tasks', { project_id: proj.id, title: 'x', position: 'NaN' }]]) ok((await rest(ana.t, 'POST', tb, r)).s === 400, what + ' não entra');
  for (const b of [[null], [1], [{ id: 'a' }], [{ x: 'a' }], { a: 1 }]) ok((await rpc(ana.t, 'save_doc', { p_doc: doc.id, p_base: 0, p_blocks: b })).s === 400, 'um documento com bloco torto não grava: ' + JSON.stringify(b));
  const img = (await rest(ana.t, 'POST', 'refs', { project_id: proj.id, kind: 'image', path: proj.id + '/a-1.webp', thumb: proj.id + '/a-1-p.webp' })).d[0];
  ok((await rest(beto.t, 'PATCH', 'refs?id=eq.' + img.id, { path: proj.id + '/b-2.webp', title: 'ok' })).d[0].path === img.path, 'o arquivo de uma referência não troca depois de criada');
  const stamps = (await Promise.all([1, 2, 3, 4, 5, 6].map((i) => rest(i % 2 ? ana.t : beto.t, 'PATCH', 'tasks?id=eq.' + task.id, { priority: i % 3 })))).map((r) => r.d[0].updated_at);
  ok(new Set(stamps).size === 6 && (await rest(ana.t, 'GET', 'tasks?id=eq.' + task.id)).d[0].updated_at === stamps.sort().pop(), 'a última mudança é sempre a que parece mais nova', stamps);

  // documentos: duas gravações por cima da mesma versão
  const s1 = (await rpc(ana.t, 'save_doc', { p_doc: doc.id, p_base: 0, p_blocks: [{ id: 'a', x: 'um' }] })).d, s2 = (await rpc(beto.t, 'save_doc', { p_doc: doc.id, p_base: 0, p_blocks: [{ id: 'b', x: 'dois' }] })).d;
  ok(s1.ok && s1.version === 1, 'o documento grava', s1);
  ok(s2.ok === false && s2.version === 1 && s2.blocks[0].x === 'um', 'uma versão velha não apaga a nova, e recebe a de agora', s2);
  ok(denied(await rest(ana.t, 'PATCH', 'doc_bodies?doc_id=eq.' + doc.id, { blocks: [] })), 'o texto de um documento só muda por save_doc');

  // imagens
  const file = proj.id + '/abc-1.png', up = (t, f, type) => call(t, 'POST', '/storage/v1/object/refs/' + f, PNG, { 'Content-Type': type || 'image/png' });
  ok((await up(ana.t, file)).s === 200, 'um membro manda imagem');
  ok((await up(ana.t, proj.id + '/x.svg', 'image/svg+xml')).s >= 400, 'SVG não entra (pode levar código)');
  ok((await up(ana.t, 'solto.png')).s >= 400, 'uma imagem fora da pasta de um projeto não entra');
  ok((await up(stranger.t, proj.id + '/abc-2.png')).s >= 400, 'quem não é do time não manda imagem');
  ok((await up(null, proj.id + '/abc-3.png')).s >= 400, 'sem entrar, ninguém manda imagem');
  const sign = (t) => call(t, 'POST', '/storage/v1/object/sign/refs/' + file, { expiresIn: 60 });
  ok((await sign(beto.t)).d.signedURL, 'o time abre a imagem');
  ok(!(await sign(stranger.t)).d.signedURL && !(await sign(null)).d.signedURL, 'os outros não abrem a imagem');
  ok((await fetch(URL_ + '/storage/v1/object/public/refs/' + file)).status >= 400, 'a imagem não tem endereço público');
  const list = await call(stranger.t, 'POST', '/storage/v1/object/list/refs', { prefix: proj.id });
  ok(!Array.isArray(list.d) || !list.d.length, 'os outros não listam as imagens', list.d);

  // quem não é do time, com e sem login: nada em tabela nenhuma
  for (const [who, t] of [['sem entrar', null], ['de fora do time', stranger.t]]) {
    for (const tb of TABLES) {
      const r = await rest(t, 'GET', tb + (tb === 'invites' ? '?select=id' : '?select=*'));
      ok(denied(r) || (Array.isArray(r.d) && !r.d.length), who + ': não lê ' + tb, r);
      const add = { members: { user_id: stranger.id, role: 'owner' }, invites: { code_hash: 'x', role: 'owner' }, projects: { name: 'x' }, checks: { task_id: task.id, title: 'x' }, doc_bodies: { doc_id: doc.id }, comments: { task_id: task.id, body: 'x' }, refs: { project_id: proj.id, kind: 'note' } }[tb] || { project_id: proj.id, title: 'x' };
      ok(denied(await rest(t, 'POST', tb, add)), who + ': não grava em ' + tb);
      const key = { members: 'user_id', doc_bodies: 'doc_id' }[tb] || 'id';
      for (const m of ['PATCH', 'DELETE']) { const e = await rest(t, m, tb + '?' + key + '=not.is.null&select=' + key, m === 'PATCH' ? { [key]: stranger.id } : undefined); ok(denied(e) || (Array.isArray(e.d) && !e.d.length), who + ': ' + m + ' em ' + tb + ' não pega nada', e); }
    }
    for (const [f, b] of [['create_invite', {}], ['set_member', { p_user: stranger.id, p_role: 'owner', p_active: true }], ['save_doc', { p_doc: doc.id, p_base: 1, p_blocks: [] }]]) ok(denied(await rpc(t, f, b)), who + ': não chama ' + f);
  }
  ok(denied(await rpc(null, 'enter')) && denied(await rpc(null, 'use_invite', { p_code: 'x' })), 'sem entrar: nem enter, nem use_invite');
  ok((await rpc(null, 'ping')).d === 1, 'o sinal de vida responde sem entrar, e só diz 1');
  for (const f of ['new_code', 'first_code', 'is_member', 'discord_name']) ok((await rpc(owner.t, f)).s === 404, 'a função interna ' + f + ' não aparece na API');

  // um membro não vira dono, nem faz o que é só do dono
  ok(denied(await rest(ana.t, 'PATCH', 'members?user_id=eq.' + ana.id, { role: 'owner' })), 'um membro não muda o próprio papel');
  ok(denied(await rpc(ana.t, 'set_member', { p_user: ana.id, p_role: 'owner', p_active: true })), 'nem pela função');
  ok(denied(await rpc(ana.t, 'create_invite')), 'um membro não convida');
  ok((await rpc(owner.t, 'create_invite', { p_role: 'owner' })).s === 404, 'convite de dono não existe: só set_member faz um dono');
  ok(!(await rest(ana.t, 'GET', 'invites?select=id')).d.length, 'um membro não vê os convites');
  ok(denied(await rest(owner.t, 'GET', 'invites?select=code_hash')), 'nem o dono lê o resumo dos códigos');
  ok(denied(await rest(ana.t, 'PATCH', 'projects?id=eq.' + proj.id, { deleted_at: new Date().toISOString() })), 'um membro não apaga um projeto');
  ok(!(await rest(ana.t, 'DELETE', 'projects?id=eq.' + proj.id)).d.length, 'nem apaga de vez');
  ok(!(await rest(ana.t, 'DELETE', 'tasks?id=eq.' + task.id)).d.length, 'uma tarefa só sai de vez pelo dono');
  ok((await rest(ana.t, 'PATCH', 'tasks?id=eq.' + task.id, { deleted_at: new Date().toISOString() })).d[0]?.deleted_at, 'mas o membro manda para a Lixeira');
  ok(!(await rest(beto.t, 'PATCH', 'comments?id=eq.' + comment.id, { body: 'mudei' })).d.length, 'ninguém muda o comentário de outro');
  ok(!(await rest(beto.t, 'DELETE', 'comments?id=eq.' + comment.id)).d.length, 'nem apaga');

  // tirar do time vale na hora, com a mesma sessão ainda aberta
  ok((await rpc(owner.t, 'set_member', { p_user: beto.id, p_role: 'member', p_active: false })).s < 300, 'o dono tira alguém');
  ok(!(await rest(beto.t, 'GET', 'tasks?select=id')).d.length && !(await sign(beto.t)).d.signedURL && (await rpc(beto.t, 'enter')).d === null, 'quem saiu para de ver tudo na hora');
  ok((await rpc(owner.t, 'set_member', { p_user: owner.id, p_role: 'member', p_active: true })).s === 400, 'o último dono não consegue deixar de ser dono');
  ok((await rpc(owner.t, 'set_member', { p_user: owner.id, p_role: 'owner', p_active: false })).s === 400, 'nem sair');
  await rpc(owner.t, 'set_member', { p_user: ana.id, p_role: 'owner', p_active: true });
  const kept = (await rpc(ana.t, 'create_invite')).d;
  await rpc(owner.t, 'set_member', { p_user: ana.id, p_role: 'member', p_active: false });
  ok(/^[0-9A-F-]{19}$/.test(kept) && (await rpc(ana.t, 'use_invite', { p_code: kept })).d === false && (await rpc(ana.t, 'enter')).d === null, 'um dono tirado não volta por um convite que ele mesmo guardou');
  const back = (await rpc(owner.t, 'create_invite')).d;
  ok((await rpc(beto.t, 'use_invite', { p_code: back })).d === true && (await rpc(beto.t, 'enter')).d?.role === 'member', 'quem saiu volta com um convite novo');
  ok((await rest(owner.t, 'DELETE', 'projects?id=eq.' + proj.id)).d.length === 1 && !(await rest(owner.t, 'GET', 'tasks?project_id=eq.' + proj.id)).d.length, 'o dono apaga de vez, e o que é do projeto vai junto');

  console.log(bad ? bad + ' de ' + n + ' FALHARAM' : 'Tudo certo: ' + n + ' conferências.');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
