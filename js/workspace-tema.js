// ===== Os temas da área de trabalho =====
// Roda no <head>, antes de a página aparecer, para ela já abrir na cor certa. A escolha é de cada pessoa e fica no navegador
// dela (hr-workspace-tema); sem escolha, o Claro. As cores de cada tema estão no alto de css/workspace.css ([data-tema]).
// Um tema novo: uma linha aqui (o nome no CSS, o nome na tela e a cor da barra do navegador no celular) e um bloco lá.
(function () {
  'use strict';
  const KEY = 'hr-workspace-tema', root = document.documentElement;
  const list = [['claro', 'Claro', '#f4f6fa'], ['menta', 'Menta', '#ecf6f1'], ['rosa', 'Rosa', '#fcf0f3'], ['escuro', 'Escuro', '#182031'], ['floresta', 'Floresta', '#12221d'], ['ameixa', 'Ameixa', '#22172b']];
  const known = (id) => list.find((t) => t[0] === id) || list[0], saved = () => { try { return localStorage.getItem(KEY); } catch (e) { return ''; } };
  function show(id) { const t = known(id); root.dataset.tema = t[0]; const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t[2]; }
  window.WSTema = { list, get: () => root.dataset.tema, set(id) { show(id); try { localStorage.setItem(KEY, root.dataset.tema); } catch (e) {} } };
  show(saved());
  window.addEventListener('storage', (e) => { if (e.key === KEY) show(e.newValue); });      // outra aba trocou
})();
