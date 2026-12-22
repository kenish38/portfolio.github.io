// O sinal de vida da área de trabalho: o plano grátis do Supabase pausa um banco que passa uns 7 dias quase sem uso (os dados
// ficam, mas a página não abre até o dono clicar em Restore). Uns pedidos por dia costumam bastar, sem garantia do Supabase.
// Quem chama é a conferência diária das imagens (tools/conferir-imagens.js), que já roda todo dia: uma automação nova em
// .github/workflows atrapalharia a limpeza do histórico (ver tools/limpar-historico.sh). Só usa a chave pública, e a função
// ping do banco só responde 1. À mão:   node tools/workspace/acordar.js
'use strict';
const fs = require('fs'), path = require('path');

async function acordar() {
  const src = fs.readFileSync(path.join(__dirname, '../../js/workspace-config.js'), 'utf8');
  const url = (/\burl:\s*'([^']*)'/.exec(src) || [])[1], key = (/\bkey:\s*'([^']*)'/.exec(src) || [])[1];
  if (!url || !key) return 'Área de trabalho: ainda não ligada.';
  let last = 0;
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url + '/rest/v1/rpc/ping', { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15000) });
    last = r.status; await r.text();
  }
  return last === 200 ? 'Área de trabalho: o banco respondeu.' : 'Área de trabalho: o banco respondeu ' + last + ' (se estiver pausado, religue no painel do Supabase).';
}
module.exports = acordar;
if (require.main === module) acordar().then(console.log, (e) => { console.error('Área de trabalho: o banco não respondeu (' + e.message + ').'); process.exit(1); });
