#!/usr/bin/env python3
# Refaz a página dos Termos de Prestação de Serviços (termos/index.html) a partir de tools/termos.json e grava a cópia
# permanente da versão em texto puro (termos/<versao>/en.txt e pt.txt).
#
# A cópia permanente é a prova de qual texto o cliente aceitou: o e-mail do botão Concordo leva o endereço dela e a
# impressão digital (SHA-256) dela. Por isso uma versão publicada NUNCA muda: se o texto do termos.json mudar e a versão
# continuar a mesma, o script para e avisa. Para mudar os termos, suba a "versao" (1.0 -> 1.1) e a "data" no termos.json
# e rode de novo: a versão nova ganha os arquivos dela e as antigas ficam onde estão (quem aceitou a 1.0 continua com o
# texto da 1.0, como diz a cláusula 18).
#
# Uso, da pasta do repositório:   python3 tools/termos.py     (depois, python3 tools/versao.py antes de publicar)
import hashlib, html, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://henriquerocha.dev.br'
T = json.load(open(os.path.join(ROOT, 'tools', 'termos.json'), encoding='utf-8'))
LANGS = ('en', 'pt')


def e(t):
    return html.escape(t, quote=True)


def inline(t, lang):
    # [[7]] vira o link para a cláusula 7; o resto é texto
    out, pos = '', 0
    for m in re.finditer(r'\[\[(\d+)\]\]', t):
        out += e(t[pos:m.start()])
        out += '<a href="#%s">%s&nbsp;%s</a>' % (m.group(1), 'clause' if lang == 'en' else 'cláusula', m.group(1))   # sem quebrar entre a palavra e o número
        pos = m.end()
    return out + e(t[pos:])


def plain(t, lang):
    return re.sub(r'\[\[(\d+)\]\]', lambda m: ('clause ' if lang == 'en' else 'cláusula ') + m.group(1), t)


# ---------- a cópia permanente, em texto puro ----------
def texto(lang):
    pt = lang == 'pt'
    L = ['TERMOS DE PRESTAÇÃO DE SERVIÇOS' if pt else 'TERMS OF SERVICE',
         'Henrique Rocha (kenish38), ' + ('desenvolvimento e produção digital' if pt else 'development and digital production'),
         ('Versão %s, em vigor desde %s' if pt else 'Version %s, in effect since %s') % (T['versao'], T['data_' + lang]),
         SITE + '/termos/',
         'Esta é a cópia permanente do texto desta versão: ela não muda depois de publicada.' if pt else
         'This is the permanent copy of this version\'s text: it does not change after publication.',
         '']
    L += [plain(p, lang) for p in T['intro'][lang]] + ['', 'Nestes termos:' if pt else 'In these terms:']
    L += ['- %s: %s' % (a, b) for a, b in T['definicoes'][lang]]
    L += ['', 'EM RESUMO' if pt else 'IN SHORT'] + ['- ' + plain(p, lang) for p in T['resumo'][lang]] + [T['resumo_nota'][lang]]
    for i, c in enumerate(T['clausulas'], 1):
        L += ['', '%02d. %s' % (i, c[lang].upper())]
        for p in c['texto_' + lang]:
            if isinstance(p, str):
                L.append(plain(p, lang))
            else:
                L += ['  - ' + plain(x, lang) for x in p['lista']]
    return '\n'.join(L) + '\n'


def gravar_copias():
    hashes = {}
    pasta = os.path.join(ROOT, 'termos', T['versao'])
    os.makedirs(pasta, exist_ok=True)
    for lang in LANGS:
        dado = texto(lang).encode('utf-8')
        caminho = os.path.join(pasta, lang + '.txt')
        if os.path.exists(caminho) and open(caminho, 'rb').read() != dado and '--refazer-versao' not in sys.argv:
            sys.exit('termos/%s/%s.txt já existe com outro texto. Uma versão publicada não muda: suba a "versao" e a "data" '
                     'no tools/termos.json. (Só se a versão ainda NÃO foi publicada: --refazer-versao.)' % (T['versao'], lang))
        open(caminho, 'wb').write(dado)
        hashes[lang] = hashlib.sha256(dado).hexdigest()
    return hashes


# ---------- a página ----------
def bloco(itens, lang, pad):
    L = []
    for it in itens:
        if isinstance(it, str):
            L.append(pad + '<p>%s</p>' % inline(it, lang))
        else:
            L += [pad + '<ul>'] + [pad + '  <li>%s</li>' % inline(li, lang) for li in it['lista']] + [pad + '</ul>']
    return L


def par(en, pt, pad, cls=''):
    """os dois idiomas lado a lado: o CSS mostra só o da vez (o lang do <html>, que o js/i18n.js troca)"""
    c = ' class="%s"' % cls if cls else ''
    return [pad + '<div%s lang="en">' % c] + en + [pad + '</div>', pad + '<div%s lang="pt-BR">' % c] + pt + [pad + '</div>']


def pagina(h):
    V, MAIL, DISCORD = T['versao'], T['email'], T['discord']
    P = '      '
    L = []
    a = L.append
    a('<!doctype html>')
    a('<html lang="en">')
    a('<head>')
    a('  <meta charset="utf-8">')
    a('  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">')
    a('  <!-- TERMOS DE PRESTAÇÃO DE SERVIÇOS: uma página à parte, séria, com cara de contrato (sem efeitos).')
    a('       FEITA POR tools/termos.py, a partir de tools/termos.json: não mude à mão, mude o texto lá e rode o script.')
    a('       Os dois idiomas ficam lado a lado, cláusula por cláusula (<div lang="en"> e <div lang="pt-BR">), e o css/termos.css')
    a('       mostra só o da vez (o mesmo botão EN/PT e a mesma escolha guardada do site, js/i18n.js). Cada cláusula tem o')
    a('       número como endereço: henriquerocha.dev.br/termos/#7 abre direto na 7. No fim, o botão Concordo (js/termos.js).')
    a('       Segurança: só arquivos deste site, nenhum script de fora, nada de estilo no próprio HTML; o formulário não é')
    a('       enviado a lugar nenhum (form-action none): o botão só abre o e-mail da própria pessoa. -->')
    a('''  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">''')
    a('  <meta name="referrer" content="strict-origin-when-cross-origin">')
    a('  <title data-pt="Termos de Prestação de Serviços — Henrique Rocha (kenish38)">Terms of Service — Henrique Rocha (kenish38)</title>')
    a('  <meta name="description" content="How Henrique Rocha (kenish38) works on commissions and projects: use of AI in production, pricing, payments, revisions, delivery and rights." data-pt-content="Como Henrique Rocha (kenish38) trabalha em comissões e projetos: uso de IA na produção, preço, pagamentos, revisões, entrega e direitos.">')
    a('  <meta name="author" content="Henrique Rocha">')
    a('  <meta name="theme-color" content="#141414">')
    a('  <meta name="color-scheme" content="dark">')
    a('  <link rel="canonical" href="%s/termos/">' % SITE)
    a('  <!-- a prévia do link (Discord, WhatsApp): nos dois idiomas, porque quem recebe o link pode ser daqui ou de fora -->')
    a('  <meta property="og:type" content="website">')
    a('  <meta property="og:site_name" content="Henrique Rocha">')
    a('  <meta property="og:title" content="Termos de Serviço / Terms of Service — Henrique Rocha (kenish38)">')
    a('  <meta property="og:description" content="Como eu trabalho: uso de IA, preço, pagamentos, revisões e direitos. How I work: AI use, pricing, payments, revisions and rights.">')
    a('  <meta property="og:url" content="%s/termos/">' % SITE)
    a('  <meta property="og:image" content="%s/img/share.jpg">' % SITE)
    a('  <meta property="og:image:width" content="1200">')
    a('  <meta property="og:image:height" content="630">')
    a('  <meta property="og:locale" content="en_US">')
    a('  <meta property="og:locale:alternate" content="pt_BR">')
    a('  <meta name="twitter:card" content="summary">')
    a('  <link rel="icon" type="image/svg+xml" href="/img/favicon.svg">')
    a('  <link rel="icon" type="image/png" sizes="32x32" href="/img/favicon-32.png">')
    a('  <link rel="apple-touch-icon" href="/img/apple-touch-icon.png">')
    a('  <link rel="preload" href="/fonts/archivo-latin.woff2" as="font" type="font/woff2" crossorigin>')
    a('  <link rel="stylesheet" href="/css/termos.css">')
    a('</head>')
    a('<body>')
    a('  <header class="bar">')
    a('    <a class="brand" href="/">')
    a('      <span class="brand__name">Henrique Rocha</span>')
    a('      <span class="brand__role" data-pt="Voltar ao portfólio">Back to the portfolio</span>')
    a('    </a>')
    a('    <div class="lang" role="group" aria-label="Language" data-pt-aria-label="Idioma">')
    a('      <button type="button" data-lang="en" aria-pressed="true">EN</button>')
    a('      <button type="button" data-lang="pt" aria-pressed="false">PT</button>')
    a('    </div>')
    a('  </header>')
    a('')
    a('  <main class="terms">')
    a('    <header class="terms__head">')
    a('      <h1 class="terms__title" data-pt="Termos de Prestação de Serviços">Terms of Service</h1>')
    a('      <p class="terms__by" data-pt="Henrique Rocha (kenish38), desenvolvimento e produção digital">Henrique Rocha (kenish38), development and digital production</p>')
    a('      <div class="terms__meta">')
    a('        <p class="terms__version"><span data-pt="Versão %s, em vigor desde">Version %s, in effect since</span> <time datetime="%s" data-pt="%s">%s</time></p>' % (V, V, T['data'], T['data_pt'], T['data_en']))
    a('        <!-- aparece com JavaScript (js/termos.js): abre a janela de imprimir do navegador, onde dá para salvar em PDF -->')
    a('        <button type="button" class="terms__print" hidden data-pt="Imprimir ou salvar em PDF">Print or save as PDF</button>')
    a('      </div>')
    a('    </header>')
    a('')
    a('    <section class="terms__intro" aria-label="Introduction" data-pt-aria-label="Introdução">')

    def defs(lang):
        out = bloco(T['intro'][lang], lang, P + '  ')
        out.append(P + '  <p class="terms__deflead">%s</p>' % ('In these terms:' if lang == 'en' else 'Nestes termos:'))
        out.append(P + '  <dl class="terms__defs">')
        out += [P + '    <div><dt>%s</dt><dd>%s</dd></div>' % (e(t), e(d)) for t, d in T['definicoes'][lang]]
        out.append(P + '  </dl>')
        return out
    L.extend(par(defs('en'), defs('pt'), P))
    a('    </section>')
    a('')
    a('    <!-- o resumo: o que mais dá problema, em seis linhas, com o número da cláusula de cada uma -->')
    a('    <section class="terms__sum" aria-labelledby="resumo">')
    a('      <h2 class="terms__sumtitle" id="resumo" data-pt="Em resumo">In short</h2>')

    def resumo(lang):
        return ([P + '  <ul>'] + [P + '    <li>%s</li>' % inline(t, lang) for t in T['resumo'][lang]] +
                [P + '  </ul>', P + '  <p class="terms__sumnote">%s</p>' % e(T['resumo_nota'][lang])])
    L.extend(par(resumo('en'), resumo('pt'), P))
    a('    </section>')
    a('')
    a('    <nav class="terms__toc" aria-labelledby="indice">')
    a('      <h2 class="terms__toctitle" id="indice" data-pt="Cláusulas">Clauses</h2>')
    a('      <ol>')
    for i, c in enumerate(T['clausulas'], 1):
        a('        <li><a href="#%d"><span class="terms__n">%02d</span> <span data-pt="%s">%s</span></a></li>' % (i, i, e(c['pt']), e(c['en'])))
    a('      </ol>')
    a('    </nav>')
    a('')
    a('    <div class="terms__body">')
    for i, c in enumerate(T['clausulas'], 1):
        a('      <section class="clause" id="%d" aria-labelledby="c%d">' % (i, i))
        a('        <a class="clause__n" href="#%d" aria-hidden="true" tabindex="-1">%02d</a>' % (i, i))
        a('        <h2 class="clause__title" id="c%d"><span class="visually-hidden">%d. </span><span data-pt="%s">%s</span></h2>' % (i, i, e(c['pt']), e(c['en'])))
        L.extend(par(bloco(c['texto_en'], 'en', '          '), bloco(c['texto_pt'], 'pt', '          '), '        ', 'clause__text'))
        a('      </section>')
    a('    </div>')
    a('')
    txt = {lang: '%s/termos/%s/%s.txt' % (SITE, V, lang) for lang in LANGS}
    a('    <!-- CONCORDO: a pessoa preenche o nome e o usuário, e o botão abre o e-mail dela com a mensagem de aceite pronta,')
    a('         endereçada ao dono, no idioma em que ela está lendo (js/termos.js). A mensagem leva a versão, a data e a hora,')
    a('         o endereço da cópia permanente da versão (termos/<versao>/en.txt ou pt.txt) e a impressão digital SHA-256 dela')
    a('         (os data-* do formulário, que o tools/termos.py calcula). O texto inteiro não cabe: o Chrome e o Edge do Windows')
    a('         não abrem um link de e-mail com mais de 2.048 caracteres, e os termos têm mais de 15 mil. Nada é guardado nem')
    a('         enviado pelo site: o e-mail sai da conta da própria pessoa, e ela fica com ele nos enviados. -->')
    a('    <section class="agree" id="concordo" aria-labelledby="agree-title">')
    a('      <h2 class="agree__title" id="agree-title" data-pt="Concordar com estes termos">Agree to these terms</h2>')
    L.extend(par(
        [P + '  <p>Fill in your name and username and press <strong>I agree</strong>. Your email opens with the message ready and addressed to me, with the version and date of these terms: just send it. It stays in your sent mail and in my inbox, so we both keep a record.</p>',
         P + '  <p class="agree__small">The message identifies you, the date and time, and the exact version you accepted: the link to the <a href="%s">permanent copy of this version</a> and its SHA-256 fingerprint, which proves the exact text. A document number is optional, but it makes the record stronger.</p>' % txt['en']],
        [P + '  <p>Preencha o seu nome e o seu usuário e toque em <strong>Concordo</strong>. O seu e-mail abre com a mensagem pronta e endereçada a mim, com a versão e a data destes termos: é só enviar. Ela fica nos seus enviados e na minha caixa de entrada, então nós dois ficamos com o registro.</p>',
         P + '  <p class="agree__small">A mensagem identifica você, a data e a hora e a versão exata que você aceitou: o link da <a href="%s">cópia permanente desta versão</a> e a impressão digital SHA-256 dela, que comprova exatamente o texto. O documento é opcional, mas deixa o registro mais forte.</p>' % txt['pt']], P))
    a('      <form class="agree__form" hidden data-email="%s" data-versao="%s" data-data-en="%s" data-data-pt="%s" data-pagina="%s/termos/" data-txt-en="%s" data-txt-pt="%s" data-hash-en="%s" data-hash-pt="%s" data-aceite="%d">'
      % (e(MAIL), e(V), e(T['data_en']), e(T['data_pt']), SITE, txt['en'], txt['pt'], h['en'], h['pt'], len(T['clausulas'])))
    a('        <div class="agree__fields">')
    a('          <label class="agree__field"><span data-pt="Nome completo">Full name</span><input name="nome" type="text" required minlength="3" maxlength="60" autocomplete="name"></label>')
    a('          <label class="agree__field"><span data-pt="Usuário no Discord ou no Roblox">Discord or Roblox username</span><input name="usuario" type="text" required maxlength="32" autocomplete="nickname" autocapitalize="none" spellcheck="false"></label>')
    a('          <label class="agree__field agree__field--opt"><span data-pt="CPF, CNPJ ou outro documento (opcional)">ID or tax number (optional)</span><input name="documento" type="text" maxlength="20" autocomplete="off" spellcheck="false"></label>')
    a('        </div>')
    a('        <button type="submit" class="agree__btn" data-pt="Concordo">I agree</button>')
    a('      </form>')
    a('      <!-- depois do clique: outros jeitos de enviar, para quem não tem um aplicativo de e-mail no computador, e a mensagem -->')
    a('      <div class="agree__done" hidden>')
    a('        <p class="agree__note" role="status" data-pt="O seu e-mail deve abrir com a mensagem. Se não abriu, envie por aqui:">Your email should open with the message. If it didn\'t, send it from here:</p>')
    a('        <!-- só com nome, usuário e documento enormes e cheios de acentos: o link passa de 2.048 caracteres e o Chrome do Windows não abre -->')
    a('        <p class="agree__long" hidden data-pt="Esta mensagem ficou longa demais para alguns computadores: se nada abriu, use o Gmail, o Outlook ou o Copiar.">This message is too long for some computers: if nothing opened, use Gmail, Outlook or Copy.</p>')
    a('        <div class="agree__ways">')
    a('          <a class="agree__way" data-k="gmail" target="_blank" rel="noopener noreferrer" data-pt="Abrir no Gmail">Open in Gmail</a>')
    a('          <a class="agree__way" data-k="outlook" target="_blank" rel="noopener noreferrer" data-pt="Abrir no Outlook">Open in Outlook</a>')
    a('          <a class="agree__way" data-k="mailto" data-pt="Abrir o aplicativo de e-mail">Open my email app</a>')
    a('          <button type="button" class="agree__way agree__copy" data-pt="Copiar a mensagem" data-done="Message copied" data-pt-done="Mensagem copiada">Copy the message</button>')
    a('        </div>')
    a('        <p class="agree__label" data-pt="A mensagem">The message</p>')
    a('        <pre class="agree__msg"></pre>')
    a('      </div>')
    a('      <noscript>')
    L.extend(par(
        [P + '    <p>To agree, email <a href="mailto:%s">%s</a> saying that you have read and agree to version %s of these terms, with your full name and your Discord or Roblox username.</p>' % (MAIL, MAIL, V)],
        [P + '    <p>Para concordar, mande um e-mail para <a href="mailto:%s">%s</a> dizendo que leu e concorda com a versão %s destes termos, com o seu nome completo e o seu usuário no Discord ou no Roblox.</p>' % (MAIL, MAIL, V)], P + '  '))
    a('      </noscript>')
    a('    </section>')
    a('')
    a('    <footer class="terms__end">')
    L.extend(par(
        [P + '  <p>Questions about these terms? Ask before closing the deal: <a href="%s" target="_blank" rel="noopener">Discord</a> or <a href="mailto:%s">%s</a>.</p>' % (DISCORD, MAIL, MAIL)],
        [P + '  <p>Dúvidas sobre estes termos? Pergunte antes de fechar: <a href="%s" target="_blank" rel="noopener">Discord</a> ou <a href="mailto:%s">%s</a>.</p>' % (DISCORD, MAIL, MAIL)], P))
    a('      <p class="terms__print-url">henriquerocha.dev.br/termos</p>')
    a('    </footer>')
    a('  </main>')
    a('')
    a('  <footer class="foot">')
    a('    <p>© 2026 Henrique Rocha</p>')
    a('    <a href="/" data-pt="Voltar ao portfólio">Back to the portfolio</a>')
    a('  </footer>')
    a('')
    a('  <script src="/js/i18n.js"></script>')
    a('  <script src="/js/termos.js"></script>')
    a('</body>')
    a('</html>')
    return '\n'.join(L) + '\n'


if __name__ == '__main__':
    h = gravar_copias()
    out = os.path.join(ROOT, 'termos', 'index.html')
    novo = pagina(h)
    # mantém os carimbos ?v= que o tools/versao.py já pôs (ele roda depois, de qualquer jeito)
    if os.path.exists(out):
        velho = open(out, encoding='utf-8').read()
        for m in re.finditer(r'((?:href|src)="(/[\w./-]+))\?v=[0-9a-f]+"', velho):
            novo = novo.replace(m.group(1) + '"', m.group(0))
    open(out, 'w', encoding='utf-8', newline='\n').write(novo)
    print('termos/index.html e termos/%s/{en,pt}.txt prontos (versão %s, %s)' % (T['versao'], T['versao'], T['data']))
    for lang in LANGS:
        print('  %s.txt  sha256 %s' % (lang, h[lang]))
