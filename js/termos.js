// ===== Termos de Prestação de Serviços (termos/index.html) =====
// Duas coisas: o botão "Imprimir ou salvar em PDF" e o Concordo, no fim. O idioma é o js/i18n.js, o mesmo do site.
(function () {
  function pt() { return document.documentElement.lang === 'pt-BR'; }

  // --- imprimir: o botão só aparece quando há JavaScript; o css/termos.css deixa a impressão em preto no branco ---
  var printBtn = document.querySelector('.terms__print');
  if (printBtn && typeof window.print === 'function') {
    printBtn.hidden = false;
    printBtn.addEventListener('click', function () { window.print(); });
  }

  // --- Concordo: monta o e-mail de aceite e abre o aplicativo de e-mail da pessoa ---
  // A mensagem sai no idioma em que a pessoa está lendo, com o nome e o usuário que ela preencheu, a data e a hora (com o
  // fuso), a versão dos termos, o endereço da cópia permanente da versão e a impressão digital SHA-256 dela. O site não
  // guarda nem envia nada: só abre o e-mail. Como muita gente não tem um aplicativo de e-mail no computador, depois do
  // clique aparecem o Gmail, o Outlook, o aplicativo de novo e o Copiar, com a mensagem inteira à vista.
  var form = document.querySelector('.agree__form');
  if (!form) return;
  var done = document.querySelector('.agree__done'), msgBox = document.querySelector('.agree__msg');
  var copyBtn = document.querySelector('.agree__copy'), copyEn = copyBtn.textContent;   // o HTML vem em inglês
  var d = form.dataset, last = null;
  form.hidden = false;

  function clean(s) { return String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function when(t, isPt) {
    var off = -t.getTimezoneOffset(), sign = off >= 0 ? '+' : '-', a = Math.abs(off);
    var utc = 'UTC' + sign + two(Math.floor(a / 60)) + ':' + two(a % 60), zone = '';
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    var s;
    try {
      s = isPt ? t.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' })
               : t.toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'medium' });
    } catch (e) { s = t.toISOString(); }
    return s + ' (' + (zone ? zone + ', ' : '') + utc + ')';
  }
  // curto: sem o nome no assunto (só quando o link passaria de 2.000 caracteres, com um nome enorme e cheio de acentos)
  // O que faz o e-mail valer como registro do aceite: a declaração expressa; quem aceitou (nome, usuário, documento se
  // houver, e o próprio endereço de quem envia); o texto exato (versão, cópia permanente e impressão digital SHA-256); a
  // data e a hora com o fuso (o servidor de e-mail ainda carimba a dele); a declaração de maioridade ou de autorização do
  // responsável; e o reconhecimento do e-mail como meio válido de aceite (art. 10, § 2º, da MP 2.200-2/2001).
  function compose(v, t, curto) {
    var isPt = pt(), L, quem = curto ? '' : ': ' + v.nome;
    if (isPt) {
      L = ['Declaro que li, entendi e concordo integralmente com os Termos de Prestação de Serviços de Henrique Rocha (kenish38), versão ' + d.versao + ', em vigor desde ' + d.dataPt + '.',
        '',
        'Nome completo: ' + v.nome,
        'Usuário no Discord ou no Roblox: ' + v.usuario]
        .concat(v.documento ? ['Documento (CPF, CNPJ ou outro): ' + v.documento] : [])
        .concat(['Data e hora do aceite: ' + when(t, true),
        'Idioma em que li os termos: português',
        '',
        'Termos aceitos: ' + d.pagina,
        'Cópia permanente desta versão: ' + d.txtPt,
        'Impressão digital SHA-256 da cópia: ' + d.hashPt,
        '',
        'Declaro que as informações acima são verdadeiras e que sou maior de 18 anos ou tenho a autorização do meu responsável legal para esta contratação.',
        'Envio este e-mail por livre vontade, como a minha confirmação por escrito (cláusula ' + d.aceite + '), e o reconheço como meio válido de manifestar a minha concordância (art. 10, § 2º, da MP 2.200-2/2001).']);
      return { subject: 'Aceite dos Termos de Serviço (versão ' + d.versao + ')' + quem, body: L.join('\r\n') };
    }
    L = ['I declare that I have read, understood and fully agree to the Terms of Service of Henrique Rocha (kenish38), version ' + d.versao + ', in effect since ' + d.dataEn + '.',
      '',
      'Full name: ' + v.nome,
      'Discord or Roblox username: ' + v.usuario]
      .concat(v.documento ? ['ID or tax number: ' + v.documento] : [])
      .concat(['Date and time of acceptance: ' + when(t, false),
      'Language I read the terms in: English',
      '',
      'Accepted terms: ' + d.pagina,
      'Permanent copy of this version: ' + d.txtEn,
      'SHA-256 fingerprint of the copy: ' + d.hashEn,
      '',
      'I declare that the information above is true and that I am over 18 or have my legal guardian\'s permission for this agreement.',
      'I am sending this email of my own free will as my written confirmation (clause ' + d.aceite + '), and I accept it as a valid way of expressing my agreement (article 10, §2 of Brazilian Provisional Measure 2.200-2/2001).']);
    return { subject: 'Acceptance of the Terms of Service (version ' + d.versao + ')' + quem, body: L.join('\r\n') };
  }
  function links(m) {
    var to = d.email, s = encodeURIComponent(m.subject), b = encodeURIComponent(m.body);
    return {
      mailto: 'mailto:' + to + '?subject=' + s + '&body=' + b,
      gmail: 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(to) + '&su=' + s + '&body=' + b,
      outlook: 'https://outlook.live.com/mail/0/deeplink/compose?to=' + encodeURIComponent(to) + '&subject=' + s + '&body=' + b
    };
  }
  // monta (ou remonta, quando o idioma muda) a mensagem e os links do painel
  function render() {
    if (!last) return null;
    var m = compose(last, last.t), ln = links(m);
    if (ln.mailto.length > 2000) { m = compose(last, last.t, true); ln = links(m); }
    done.querySelectorAll('.agree__way[data-k]').forEach(function (a) { a.href = ln[a.dataset.k]; });
    msgBox.textContent = (pt() ? 'Para: ' : 'To: ') + d.email + '\n' + (pt() ? 'Assunto: ' : 'Subject: ') + m.subject + '\n\n' + m.body.replace(/\r\n/g, '\n');
    form.dataset.mailto = ln.mailto;        // para conferir o tamanho nos testes (o Chrome do Windows não abre mais de 2.048)
    document.querySelector('.agree__long').hidden = ln.mailto.length <= 2040;
    return ln;
  }

  // CPF e CNPJ: confere os dígitos verificadores. Isso pega número inventado ou digitado errado, mas NÃO diz de quem é o
  // documento (não existe consulta pública e gratuita de CPF por nome; quem confirma o dono é o comprovante do Pix, que
  // mostra o nome e parte do CPF de quem pagou, ou uma assinatura pelo gov.br: ver o README). O CNPJ vale também no
  // formato novo, com letras (desde julho de 2026): cada caractere vale o código dele menos 48 (A = 17), e a conta é a
  // mesma. Outro documento (de fora do Brasil) passa sem conferência.
  var DOC_MSG = {
    cpf: { en: "This CPF number doesn't check out: please verify the digits.", pt: 'Este CPF não confere: verifique os números.' },
    cnpj: { en: "This CNPJ number doesn't check out: please verify it.", pt: 'Este CNPJ não confere: verifique os números e as letras.' }
  };
  function dv(vals, weights) {
    var s = 0;
    for (var i = 0; i < weights.length; i++) s += vals[i] * weights[i];
    var r = s % 11;
    return r < 2 ? 0 : 11 - r;
  }
  function docProblem(raw) {
    var x = String(raw || '').toUpperCase().replace(/[\s.\/-]/g, ''), c;
    if (/^\d{11}$/.test(x)) {                                   // CPF
      c = x.split('').map(Number);
      return /^(\d)\1{10}$/.test(x) || dv(c, [10, 9, 8, 7, 6, 5, 4, 3, 2]) !== c[9] || dv(c, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) !== c[10] ? 'cpf' : '';
    }
    if (/^[0-9A-Z]{12}\d{2}$/.test(x)) {                        // CNPJ (só números ou com letras)
      c = x.split('').map(function (ch) { return ch.charCodeAt(0) - 48; });
      return /^(.)\1{13}$/.test(x) || dv(c, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) !== c[12] || dv(c, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) !== c[13] ? 'cnpj' : '';
    }
    return '';
  }
  form.elements.documento.addEventListener('input', function () { form.elements.documento.setCustomValidity(''); });

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var v = { t: new Date() };
    ['nome', 'usuario', 'documento'].forEach(function (k) {   // sem quebras de linha e no tamanho máximo do campo (mesmo colado)
      var el = form.elements[k]; v[k] = clean(el.value).slice(0, el.maxLength > 0 ? el.maxLength : 80).trim(); el.value = v[k];
    });
    var prob = docProblem(v.documento);
    form.elements.documento.setCustomValidity(prob ? DOC_MSG[prob][pt() ? 'pt' : 'en'] : '');
    if (!form.reportValidity()) return;
    last = v;
    var ln = render();
    done.hidden = false;
    copyBtn.textContent = pt() ? copyBtn.dataset.pt : copyEn;
    window.location.href = ln.mailto;
  });

  copyBtn.addEventListener('click', function () {
    var text = msgBox.textContent;
    function ok() { copyBtn.textContent = pt() ? copyBtn.dataset.ptDone : copyBtn.dataset.done; }
    function selectIt() {                     // sem a área de transferência: seleciona a mensagem para o Ctrl+C
      var r = document.createRange(); r.selectNodeContents(msgBox);
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, selectIt);
    else selectIt();
  });

  document.addEventListener('langchange', function () { render(); });
})();
