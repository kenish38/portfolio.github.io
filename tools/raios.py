#!/usr/bin/env python3
# Os raios da barra no meio do painel da loja (index.html, .store__bolt; o estilo em css/site.css): desenha cada raio pelo
# deslocamento do ponto médio, o jeito clássico de desenhar raio (o tronco desce tremendo, cada vez mais fino, com uns
# galhos curtos que saem para baixo), e grava os <svg> entre <!-- raios: começo --> e <!-- raios: fim -->. Três raios em
# pé (o computador e o tablet) e os mesmos deitados (o celular). As sementes fixas dão sempre os mesmos raios: para
# outros, troque as sementes e rode de novo:  python3 tools/raios.py
import math, os, random, re

AQUI = os.path.dirname(os.path.abspath(__file__))
W, H = 40, 400                 # a caixa de cada raio em pé (viewBox); a barra a estica para o tamanho dela
RAIOS = [                      # (semente, quanto o tronco se desvia, quantos galhos)
    (5, 11, 3),
    (13, 11, 3),
    (7, 14, 3),
]


def raio(x0, y0, x1, y1, desvio, nivel, rng, aspereza=0.55):
    # divide o traço ao meio e empurra o meio para o lado (cada vez menos), até o nível 0
    if nivel == 0:
        return [(x0, y0), (x1, y1)]
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    dx, dy = x1 - x0, y1 - y0
    L = math.hypot(dx, dy) or 1
    d = rng.uniform(-desvio, desvio)
    mx = max(2.5, min(W - 2.5, mx - dy / L * d))
    my += dx / L * d
    a = raio(x0, y0, mx, my, desvio * aspereza, nivel - 1, rng, aspereza)
    b = raio(mx, my, x1, y1, desvio * aspereza, nivel - 1, rng, aspereza)
    return a[:-1] + b


def desenho(semente, desvio, galhos):
    rng = random.Random(semente)
    tronco = raio(W / 2, 0, W / 2, H, desvio, 6, rng)
    ramos = []
    for _ in range(galhos):
        i = rng.randint(int(len(tronco) * 0.15), int(len(tronco) * 0.75))
        x, y = tronco[i]
        lado = -1 if x > W / 2 else 1
        ang, comp = math.radians(rng.uniform(18, 38)), rng.uniform(40, 80)
        x2 = max(2, min(W - 2, x + lado * math.sin(ang) * comp))
        ramos.append(raio(x, y, x2, y + math.cos(ang) * comp, desvio * 0.35, 4, rng))
    return tronco, ramos


def caminho(linhas, deitado):
    def p(x, y):
        return '%.1f %.1f' % ((y, x) if deitado else (x, y))
    return ' '.join('M' + ' L'.join(p(x, y) for x, y in pts) for pts in linhas)


def svg(n, semente, desvio, galhos, deitado):
    tronco, ramos = desenho(semente, desvio, galhos)
    k = ('h' if deitado else 'v') + str(n)
    vb = '0 0 %d %d' % ((H, W) if deitado else (W, H))
    return ('            <svg class="bolt__strike bolt__strike--%d bolt--%s" viewBox="%s" preserveAspectRatio="none" focusable="false">'
            '<defs><path id="bolt-%s" d="%s" vector-effect="non-scaling-stroke"/><path id="bolt-%sb" d="%s" vector-effect="non-scaling-stroke"/></defs>'
            '<use href="#bolt-%s" class="bolt__halo"/><use href="#bolt-%s" class="bolt__glow"/><use href="#bolt-%sb" class="bolt__glow bolt__glow--b"/>'
            '<use href="#bolt-%s" class="bolt__core"/><use href="#bolt-%sb" class="bolt__core bolt__core--b"/></svg>') % (
        n, 'h' if deitado else 'v', vb, k, caminho([tronco], deitado), k, caminho(ramos, deitado), k, k, k, k, k)


def main():
    linhas = ['            <!-- raios: começo (feito por tools/raios.py: não mude à mão) -->']
    for deitado in (False, True):
        linhas += [svg(n, *r, deitado) for n, r in enumerate(RAIOS, 1)]
    linhas.append('            <!-- raios: fim -->')
    p = os.path.join(AQUI, '..', 'index.html')
    t = open(p, encoding='utf-8').read()
    novo, n = re.subn(r'            <!-- raios: começo.*?<!-- raios: fim -->', lambda m: '\n'.join(linhas), t, flags=re.S)
    if n != 1:
        raise SystemExit('index.html: não achei as marcas <!-- raios: começo --> e <!-- raios: fim -->')
    open(p, 'w', encoding='utf-8').write(novo)
    print('Pronto: %d raios em pé e %d deitados no index.html.' % (len(RAIOS), len(RAIOS)))


if __name__ == '__main__':
    main()
