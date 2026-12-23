// ===== Os temas da área de trabalho =====
// Roda no <head>, antes de a página aparecer, para ela já abrir na cor certa. A escolha é de cada pessoa e fica no navegador
// dela (hr-workspace-tema); sem escolha, o Claro. As cores de cada tema estão no alto de css/workspace.css ([data-tema]).
// Um tema novo: uma linha aqui (o nome no CSS, o nome na tela e a cor da barra do navegador no celular) e um bloco lá.
(function () {
  'use strict';
  const KEY = 'hr-workspace-tema', root = document.documentElement;
  const list = [['claro', 'Claro', '#e4edff'], ['escuro', 'Escuro', '#07080d'], ['ceu', 'Céu', '#cfe7ff'], ['entardecer', 'Entardecer', '#1a0f26'], ['mata', 'Mata', '#0a2c20'], ['mergulho', 'Mergulho', '#04262f']];
  // os temas que já existiram: quem tinha um deles guardado abre no parente mais próximo (claro continua claro)
  const OLD = { menta: 'mata', floresta: 'mata', rosa: 'claro', ameixa: 'entardecer' };
  const known = (id) => list.find((t) => t[0] === (OLD[id] || id)) || list[0], saved = () => { try { return localStorage.getItem(KEY); } catch (e) { return ''; } };
  function show(id) { const t = known(id); root.dataset.tema = t[0]; const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t[2]; }
  window.WSTema = { list, get: () => root.dataset.tema, set(id) { show(id); try { localStorage.setItem(KEY, root.dataset.tema); } catch (e) {} } };
  show(saved());
  window.addEventListener('storage', (e) => { if (e.key === KEY) show(e.newValue); });      // outra aba trocou
})();
