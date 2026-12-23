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
const TABLES = ['members', 'invites', 'areas', 'projects', 'goals', 'tasks', 'checks', 'refs', 'docs', 'doc_bodies', 'comments', 'news', 'meetings', 'votes'];
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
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
  const done = (await rest(beto.t, 'PATCH', 'tasks?id=eq.' + task.id, { status: 'done' })).d[0];
  ok(done?.done_by === beto.id && done.done_at && done.created_by === ana.id, 'marcar como feita grava quem marcou', done);
  for (const f of [{ done_by: ana.id }, { answer: 'yes' }, { accepted_by: ana.id }, { due_base: day(1) }, { created_by: beto.id }, { ask_note: 'x' }]) ok(denied(await rest(beto.t, 'PATCH', 'tasks?id=eq.' + task.id, f)), 'a página não escreve ' + Object.keys(f)[0] + ' direto numa tarefa');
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

  // funções e perfil
  const builder = (await rest(ana.t, 'POST', 'areas', { name: 'Builder', color: '#aaa321' })).d[0], script = (await rest(beto.t, 'POST', 'areas', { name: 'Scripter', color: '#b1e203' })).d[0];
  ok(builder && script, 'qualquer um do time cria uma função com cor');
  ok((await rest(beto.t, 'POST', 'areas', { name: 'builder', color: '#ffffff' })).s === 409 && (await rest(beto.t, 'POST', 'areas', { name: 'X', color: 'red;}' })).s === 400, 'função repetida ou cor torta não entra');
  const prof = (await rpc(ana.t, 'save_profile', { p_name: '  Ana   Builder ', p_areas: [builder.id, builder.id] })).d; await rpc(beto.t, 'save_profile', { p_name: 'Beto', p_areas: [script.id] });
  ok(prof.name === 'Ana Builder' && prof.areas.length === 1 && prof.profile === true, 'cada um faz o seu perfil', prof);
  ok(denied(await rpc(beto.t, 'save_profile', { p_name: 'Trocado', p_areas: [], p_user: ana.id })) && (await rpc(owner.t, 'save_profile', { p_name: 'Ana Builder', p_areas: [builder.id], p_user: ana.id })).s === 200, 'ninguém muda o perfil do outro, só o dono');
  ok((await rpc(ana.t, 'save_profile', { p_name: ' ', p_areas: [] })).s === 400 && (await rpc(ana.t, 'save_profile', { p_name: 'A', p_areas: [task.id] })).s === 400, 'perfil sem nome ou com função que não existe não entra');
  await rest(beto.t, 'PATCH', 'areas?id=eq.' + script.id, { color: '#48c0ff' }); await rest(beto.t, 'PATCH', 'areas?id=eq.' + builder.id, { color: '#000000' });
  const cols = (await rest(owner.t, 'GET', 'areas?select=name,color')).d; ok(cols.find((a) => a.name === 'Scripter').color === '#48c0ff' && cols.find((a) => a.name === 'Builder').color === '#aaa321', 'a cor de uma função só muda por quem é dela (ou o dono)', cols);

  // aceitar, pedir alteração e estender o prazo
  const give = async (who, o) => (await rest(who.t, 'POST', 'tasks', { project_id: proj.id, title: 'T', ...o })), ans = (who, id, a, note, due) => rpc(who.t, 'answer_task', { p_task: id, p_answer: a, p_note: note || '', p_due: due || null });
  const a1 = (await give(beto, { area_id: builder.id, due: day(5) })).d[0];
  ok(a1.answer === 'wait' && !a1.assignee, 'qualquer um manda uma tarefa para uma função, e ela espera o aceite');
  ok((await ans(beto, a1.id, 'accept')).s === 400 && (await ans(owner, a1.id, 'accept')).s === 400 && (await ans(beto, a1.id, 'change', 'x')).s === 400, 'quem não é da função não aceita nem pede alteração, nem o dono');
  ok((await rest(beto.t, 'PATCH', 'tasks?id=eq.' + a1.id, { status: 'doing' })).s === 400, 'nem começa a tarefa antes do aceite');
  ok((await ans(ana, a1.id, 'change')).s === 400, 'pedir alteração exige o motivo ou um prazo');
  const c1 = (await ans(ana, a1.id, 'change', 'Falta a referência do templo', day(8))).d; ok(c1.answer === 'change' && c1.ask_by === ana.id && c1.ask_due === day(8) && c1.due === day(5), 'quem é da função pede alteração, com descrição e prazo novo', c1);
  ok((await ans(ana, a1.id, 'agree')).s === 400, 'quem pediu não aprova o próprio pedido');
  const g1 = (await ans(beto, a1.id, 'agree')).d; ok(g1.answer === 'yes' && g1.assignee === ana.id && g1.due === day(8) && g1.due_base === day(8), 'quem criou aceita o prazo pedido, e a tarefa já fica com quem pediu', g1);
  ok((await ans(beto, a1.id, 'extend', '', day(9))).s === 200, 'quem criou também pode aumentar'); const e1 = (await ans(ana, a1.id, 'extend', 'Prova na escola', day(10))).d; ok(e1.due === day(10) && e1.due_base === day(8), 'aumentar o prazo guarda o combinado, mesmo aumentando duas vezes', e1);
  ok((await ans(ana, a1.id, 'extend', '', day(9))).s === 400, 'o prazo novo tem de ser depois do atual');
  const hist = (await rest(owner.t, 'GET', 'comments?task_id=eq.' + a1.id + '&order=created_at')).d; ok(hist.map((h) => h.kind).join() === 'change,agree,extend,extend' && hist[3].body === 'Prova na escola' && hist[3].data.from === day(9), 'tudo fica no histórico da tarefa', hist.map((h) => h.kind));
  const a2 = (await give(beto, { area_id: builder.id, due: day(3) })).d[0], st = (await rest(ana.t, 'PATCH', 'tasks?id=eq.' + a2.id, { status: 'doing' })).d[0]; ok(st.answer === 'yes' && st.assignee === ana.id, 'começar a fazer é aceitar', st);
  const mv = (await rest(beto.t, 'PATCH', 'tasks?id=eq.' + a2.id, { due: day(5) })).d[0]; ok(mv.due_base === day(3), 'empurrar o prazo direto também marca como estendido', mv); ok((await rest(beto.t, 'PATCH', 'tasks?id=eq.' + a2.id, { due: day(3) })).d[0].due_base === day(3), 'voltar ao combinado tira a marca');
  // o prazo combinado: não some nem muda por engano
  const caio = await person('caio'); await rpc(caio.t, 'use_invite', { p_code: (await rpc(owner.t, 'create_invite')).d }); await rpc(caio.t, 'save_profile', { p_name: 'Caio', p_areas: [builder.id] });
  const no = (r) => r.s === 400, dueOf = async (who, id, due) => (await rest(who.t, 'PATCH', 'tasks?id=eq.' + id, { due })), kinds = async (id) => (await rest(beto.t, 'GET', 'comments?select=kind,data&order=created_at&task_id=eq.' + id)).d.map((x) => x.kind).join();
  const b1 = (await give(beto, { assignee: ana.id, due: day(10) })).d[0]; ok(no(await dueOf(ana, b1.id, day(20))), 'quem recebeu não muda o prazo antes de aceitar'); ok(no(await rest(ana.t, 'PATCH', 'tasks?id=eq.' + b1.id, { due: day(20), assignee: null })), 'nem largando a tarefa junto');
  ok((await ans(ana, b1.id, 'accept')).d.due_base === day(10), 'aceitar guarda o prazo combinado'); ok(no(await dueOf(caio, b1.id, day(20))), 'quem não está com a tarefa não mexe no prazo');
  await dueOf(beto, b1.id, day(2)); const b2 = (await dueOf(beto, b1.id, day(10))).d[0]; ok(b2.due_base === day(10) && await kinds(b1.id) === 'accept', 'corrigir uma data errada não vira prazo estendido', [b2, await kinds(b1.id)]);
  ok(no(await dueOf(ana, b1.id, day(12))), 'quem aceitou aumenta por Estender o prazo, não trocando a data'); await dueOf(beto, b1.id, null); const b3 = (await dueOf(beto, b1.id, day(25))).d[0]; ok(b3.due_base === day(10) && await kinds(b1.id) === 'accept,extend', 'apagar a data e pôr outra depois continua contando como estendido', b3);
  await rest(ana.t, 'PATCH', 'tasks?id=eq.' + b1.id, { assignee: null }); ok((await ans(ana, b1.id, 'accept')).d.due_base === day(10), 'largar a tarefa e pegar de novo não apaga a marca');
  await ans(ana, b1.id, 'change', 'Mais uma semana', day(32)); const b4 = (await rest(ana.t, 'PATCH', 'tasks?id=eq.' + b1.id, { status: 'doing' })).d[0]; ok(b4.answer === 'change' && b4.ask_due === day(32) && b4.status === 'doing', 'um pedido feito depois do aceite continua de pé enquanto se trabalha', b4);
  const b5 = (await ans(beto, b1.id, 'agree')).d; ok(b5.due === day(32) && b5.due_base === day(10), 'aceitar o prazo pedido depois do aceite mostra os dias a mais', b5);
  await dueOf(beto, b1.id, day(5)); const b6 = (await ans(ana, b1.id, 'extend', '', day(7))).d; ok(b6.due_base === day(5), 'estender depois de um prazo encurtado conta do encurtado', b6);
  const b7 = (await give(beto, { assignee: ana.id })).d[0]; await ans(ana, b7.id, 'accept'); ok((await dueOf(beto, b7.id, day(4))).d[0].due_base === day(4) && (await dueOf(beto, b7.id, day(6))).d[0].due_base === day(4), 'aceita sem prazo: o primeiro que puserem é o combinado');
  const b8 = (await give(beto, { area_id: builder.id })).d[0]; await ans(caio, b8.id, 'accept'); const b9 = await ans(ana, b8.id, 'accept'); ok(b9.s === 400 && b9.d.message === 'Caio já ficou com esta tarefa.', 'quem chega depois sabe quem ficou com a tarefa', b9.d);
  // a tarefa que troca de mão: o combinado é de quem aceitou
  const mv2 = async (who, id, o) => (await rest(who.t, 'PATCH', 'tasks?id=eq.' + id, o)), late = (t) => t.due_base && t.due > t.due_base;
  const d1 = (await give(beto, { area_id: builder.id, due: day(5) })).d[0]; await ans(ana, d1.id, 'accept'); await ans(ana, d1.id, 'extend', '', day(7)); await mv2(ana, d1.id, { assignee: caio.id }); await mv2(beto, d1.id, { due: day(15) }); const d2 = (await ans(caio, d1.id, 'accept')).d; ok(!late(d2) && d2.due_base === day(15), 'quem pega a tarefa de outro não herda o prazo estendido', d2);
  const d3 = (await give(beto, { area_id: builder.id, due: day(5) })).d[0]; await ans(ana, d3.id, 'accept'); await mv2(ana, d3.id, { assignee: caio.id }); await ans(caio, d3.id, 'change', '', day(9)); ok(!late((await ans(beto, d3.id, 'agree')).d), 'nem quando pede outro prazo antes de aceitar');
  const d4 = (await give(beto, { assignee: ana.id, due: day(5) })).d[0]; await mv2(ana, d4.id, { assignee: null }); await mv2(ana, d4.id, { due: day(30) }); const d5 = (await ans(ana, d4.id, 'accept')).d; ok(late(d5) && d5.due_base === day(5), 'largar, trocar a data e pegar de novo aparece como estendido', d5);
  const d6 = (await give(beto, { area_id: builder.id, due: day(5) })).d[0]; await ans(ana, d6.id, 'accept'); await mv2(ana, d6.id, { assignee: null }); await ans(ana, d6.id, 'change', 'x'); await mv2(beto, d6.id, { due: day(12) }); await ans(beto, d6.id, 'again'); ok(!late((await ans(ana, d6.id, 'accept')).d), 'prazo ajustado por quem mandou, antes do aceite, não vira estendido');
  for (const junto of [false, true]) { const d7 = (await give(beto, { assignee: ana.id, due: day(5) })).d[0]; await ans(ana, d7.id, 'accept'); await mv2(ana, d7.id, { assignee: null }); if (!junto) { await mv2(caio, d7.id, { due: day(30) }); await ans(caio, d7.id, 'accept'); } else await mv2(caio, d7.id, { due: day(30), assignee: caio.id });
    const d8 = (await rest(beto.t, 'GET', 'tasks?id=eq.' + d7.id)).d[0]; ok(d8.assignee === caio.id && late(d8) && d8.due_base === day(5), 'pegar uma tarefa largada com outra data aparece como estendido' + (junto ? ', mesmo tudo de uma vez' : ''), d8); }
  ok((await give(beto, { area_id: builder.id, assignee: beto.id })).s === 400, 'não dá para dar a tarefa a quem não é da função'); const a3 = (await give(beto, { assignee: beto.id, status: 'doing' })).d[0]; ok(a3.answer === 'yes' && a3.status === 'doing', 'quem pega para si já aceitou');
  const a4 = (await rest(ana.t, 'PATCH', 'tasks?id=eq.' + a3.id, { assignee: ana.id })).d[0]; ok(a4.answer === 'yes' && a4.assignee === ana.id, 'pegar a tarefa de outro para si'); const a5 = (await rest(beto.t, 'PATCH', 'tasks?id=eq.' + a3.id, { area_id: script.id })).d[0]; ok(a5.assignee === null && a5.answer === 'wait' && a5.status === 'todo', 'mudar a função tira quem não é dela e pede o aceite de novo', a5);
  const race2 = await Promise.all([1, 2, 3].map(() => ans(beto, a5.id, 'accept'))); ok(race2.every((r) => r.d.assignee === beto.id) && (await rest(beto.t, 'GET', 'comments?kind=eq.accept&task_id=eq.' + a5.id)).d.length === 1, 'aceitar três vezes ao mesmo tempo conta uma');
  const dn = (await rest(owner.t, 'PATCH', 'tasks?id=eq.' + (await give(beto, { area_id: builder.id })).d[0].id, { status: 'done' })).d[0]; ok(dn.status === 'done', 'o dono fecha qualquer tarefa');

  // andamento, atualizações e reuniões
  const pic = [{ path: proj.id + '/p-1.webp', thumb: proj.id + '/p-1-p.webp', w: 10, h: 10 }], pr = await rest(ana.t, 'POST', 'comments', { task_id: a1.id, kind: 'progress', images: pic }); ok(pr.d[0]?.images.length === 1, 'o andamento vai com imagens, mesmo sem texto', pr);
  ok((await rest(ana.t, 'POST', 'comments', { task_id: a1.id, kind: 'accept', body: 'x' })).s === 403 && denied(await rest(ana.t, 'PATCH', 'comments?id=eq.' + pr.d[0].id, { kind: 'accept' })) && denied(await rest(ana.t, 'POST', 'comments', { task_id: a1.id, body: 'x', data: { a: 1 } })), 'ninguém inventa um aceite no histórico');
  ok((await rest(ana.t, 'POST', 'comments', { task_id: a1.id, kind: 'progress', images: [{ path: 'https://x.y/z.png', thumb: 'a' }] })).s === 400 && (await rest(ana.t, 'POST', 'comments', { task_id: a1.id, images: [null] })).s === 400 && (await rest(ana.t, 'POST', 'comments', { task_id: a1.id })).s === 400, 'imagem de fora, vazia ou mensagem sem nada não entra');
  const sys = (await rest(ana.t, 'GET', 'comments?kind=eq.extend&task_id=eq.' + a1.id)).d.find((c) => c.created_by === ana.id); ok(!(await rest(ana.t, 'DELETE', 'comments?id=eq.' + sys.id)).d.length, 'ninguém apaga do histórico que estendeu o prazo'); ok(!(await rest(ana.t, 'PATCH', 'comments?id=eq.' + sys.id, { body: 'outro motivo' })).d.length, 'nem troca o motivo que deu');
  ok(denied(await rest(ana.t, 'POST', 'news', { project_id: proj.id, title: 'x' })), 'só o dono publica atualização'); const nw = (await rest(owner.t, 'POST', 'news', { project_id: proj.id, title: 'v0.2', body: '- Ilha nova', images: pic })).d[0]; ok(nw && (await rest(ana.t, 'GET', 'news?id=eq.' + nw.id)).d.length === 1 && !(await rest(ana.t, 'PATCH', 'news?id=eq.' + nw.id, { title: 'mudei' })).d.length, 'e o time lê, sem mudar');
  const slots = [{ id: 'a', at: '2027-01-10T22:00:00Z' }, { id: 'b', at: '2027-01-11T22:00:00.000Z' }], meet = (await rest(ana.t, 'POST', 'meetings', { title: 'Semanal', slots })).d[0]; ok(meet, 'qualquer um propõe uma reunião');
  const vt = (await rest(beto.t, 'POST', 'votes', { meeting_id: meet.id, yes: ['a'], nope: ['b'], created_by: ana.id })).d[0]; ok(vt.created_by === beto.id, 'o voto é sempre de quem está na sessão', vt); ok((await rest(beto.t, 'POST', 'votes', { meeting_id: meet.id, yes: ['b'] })).s === 409, 'um voto por pessoa'); ok(!(await rest(ana.t, 'PATCH', 'votes?id=eq.' + vt.id, { yes: [] })).d.length, 'ninguém muda o voto do outro');
  ok(!(await rest(beto.t, 'PATCH', 'meetings?id=eq.' + meet.id, { chosen: 'a' })).d.length && (await rest(ana.t, 'PATCH', 'meetings?id=eq.' + meet.id, { chosen: 'z' })).s === 400 && (await rest(ana.t, 'PATCH', 'meetings?id=eq.' + meet.id, { chosen: 'a' })).d[0].chosen === 'a', 'só quem marcou (ou o dono) fecha o horário, e só um dos propostos');
  ok((await rest(ana.t, 'POST', 'meetings', { title: 'x', slots: [] })).s === 400 && (await rest(ana.t, 'POST', 'meetings', { title: 'x', slots: [{ id: 'a', at: 'amanhã' }] })).s === 400, 'reunião sem horário, ou com horário torto, não entra');
  for (const x of [{ id: 'a', at: '2026-99-99T99:99:99Z' }, { id: 1, at: '2027-01-10T10:00:00Z' }]) ok((await rest(ana.t, 'POST', 'meetings', { title: 'x', slots: [x], chosen: String(x.id) })).s === 400, 'data que não existe ou horário sem nome também não', x);
  const note = async () => (await rest(beto.t, 'GET', 'votes?id=eq.' + vt.id)).d[0].note, setS = (l) => rest(ana.t, 'PATCH', 'meetings?id=eq.' + meet.id, { chosen: null, slots: l }); await rest(beto.t, 'PATCH', 'votes?id=eq.' + vt.id, { note: 'Só sábado' });
  await setS([slots[0]]); ok(await note() === 'Só sábado', 'tirar um horário não apaga o pedido para remarcar'); await setS([slots[0], { id: 'c', at: '2027-01-12T22:00:00Z' }]); ok(await note() === '', 'propor outro horário atende o pedido');
  await rest(beto.t, 'PATCH', 'votes?id=eq.' + vt.id, { note: 'Não posso mais' }); await rest(ana.t, 'PATCH', 'meetings?id=eq.' + meet.id, { chosen: 'c' }); await rest(ana.t, 'PATCH', 'meetings?id=eq.' + meet.id, { slots: [slots[0], { id: 'c', at: '2027-01-12T22:00:00Z' }, { id: 'd', at: '2027-01-13T22:00:00Z' }] }); ok(await note() === 'Não posso mais', 'numa reunião já marcada, o pedido continua');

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
  const mineF = proj.id + '/p-9.png'; await up(ana.t, mineF); const rm = (t, f) => call(t, 'DELETE', '/storage/v1/object/refs/' + f); ok((await rm(beto.t, mineF)).s >= 400 && (await rm(ana.t, file)).s >= 400 && (await rm(ana.t, mineF)).s === 200, 'quem mandou uma imagem de andamento apaga a sua, e só ela');
  const list = await call(stranger.t, 'POST', '/storage/v1/object/list/refs', { prefix: proj.id });
  ok(!Array.isArray(list.d) || !list.d.length, 'os outros não listam as imagens', list.d);

  // quem não é do time, com e sem login: nada em tabela nenhuma
  for (const [who, t] of [['sem entrar', null], ['de fora do time', stranger.t]]) {
    for (const tb of TABLES) {
      const r = await rest(t, 'GET', tb + (tb === 'invites' ? '?select=id' : '?select=*'));
      ok(denied(r) || (Array.isArray(r.d) && !r.d.length), who + ': não lê ' + tb, r);
      const add = { areas: { name: 'x', color: '#ffffff' }, meetings: { title: 'x', slots: [{ id: 'a', at: '2027-01-01T10:00:00Z' }] }, votes: { meeting_id: meet.id }, comments: { task_id: task.id, body: 'x' }, members: { user_id: stranger.id, role: 'owner' }, invites: { code_hash: 'x', role: 'owner' }, projects: { name: 'x' }, checks: { task_id: task.id, title: 'x' }, doc_bodies: { doc_id: doc.id }, refs: { project_id: proj.id, kind: 'note' } }[tb] || { project_id: proj.id, title: 'x' };
      ok(denied(await rest(t, 'POST', tb, add)), who + ': não grava em ' + tb);
      const key = { members: 'user_id', doc_bodies: 'doc_id' }[tb] || 'id';
      for (const m of ['PATCH', 'DELETE']) { const e = await rest(t, m, tb + '?' + key + '=not.is.null&select=' + key, m === 'PATCH' ? { [key]: stranger.id } : undefined); ok(denied(e) || (Array.isArray(e.d) && !e.d.length), who + ': ' + m + ' em ' + tb + ' não pega nada', e); }
    }
    for (const [f, b] of [['create_invite', {}], ['set_member', { p_user: stranger.id, p_role: 'owner', p_active: true }], ['save_doc', { p_doc: doc.id, p_base: 1, p_blocks: [] }], ['save_profile', { p_name: 'x', p_areas: [] }], ['answer_task', { p_task: task.id, p_answer: 'accept' }]]) ok(denied(await rpc(t, f, b)), who + ': não chama ' + f);
  }
  ok(denied(await rpc(null, 'enter')) && denied(await rpc(null, 'use_invite', { p_code: 'x' })), 'sem entrar: nem enter, nem use_invite');
  // o ícone do jogo: só o time pergunta, só com um número, e só sai um endereço de imagem do Roblox (ou nada, sem internet)
  ok(denied(await rpc(null, 'game_icon', { p_place: 1818 })), 'sem entrar, ninguém usa o banco para perguntar ao Roblox');
  ok((await rpc(stranger.t, 'game_icon', { p_place: 1818 })).d === null, 'quem não é do time não recebe ícone nenhum');
  ok((await rpc(ana.t, 'game_icon', { p_place: '1818&x=http://outro.lugar' })).s === 400, 'só um número passa: não dá para apontar o banco para outro endereço');
  const ic = await rpc(ana.t, 'game_icon', { p_place: '1818' }); ok(ic.s === 200 && (ic.d === null || /^https:\/\/[a-z0-9-]+\.rbxcdn\.com\//.test(ic.d)), 'o ícone é um endereço de imagem do Roblox', ic); if (!ic.d) console.log('aviso  sem internet no banco: o ícone não foi conferido');
  ok((await rpc(null, 'ping')).d === 1, 'o sinal de vida responde sem entrar, e só diz 1');
  for (const f of ['new_code', 'first_code', 'is_member', 'discord_name', 'has_area', 'good_images']) ok((await rpc(owner.t, f)).s === 404, 'a função interna ' + f + ' não aparece na API');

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
