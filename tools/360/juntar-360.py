#!/usr/bin/env python3
# Junta os 6 prints de um ponto do mapa (as faces de um cubo, tiradas com o script captura-360.lua no Roblox Studio)
# numa imagem 360° equirretangular (2 por 1), a que o site abre como vista 360°.
#
# Uso:  python3 juntar-360.py <pasta com os 6 prints> [saida.png] [--largura 8192]
#
# Na pasta: frente, direita, tras, esquerda, cima e baixo (.png, .jpg ou .webp; o nome pode ter mais coisa depois, como
# "frente-1.png"). Cada print pode ser mais largo que alto (a área 3D inteira do Studio): o script usa o quadrado do meio,
# que, com o campo de visão em 90° (o que o script do Studio põe), mostra exatamente 90° para cada lado.
# A saída tem a frente no meio, o horizonte na linha do meio, o céu em cima e o chão embaixo. Sem perda (PNG).
# Precisa de Python 3 com Pillow e numpy (pip install pillow numpy).
import sys, os, re
import numpy as np
from PIL import Image

FACES = ['frente', 'direita', 'tras', 'esquerda', 'cima', 'baixo']
# Para cada face, a câmera: para onde ela olha (f), a direita do print (r) e o alto do print (u), em x (direita do
# mapa), y (para cima) e z (para trás), como no Roblox (a câmera olha para -z). É o mesmo do captura-360.lua.
CAM = {
    'frente':   {'f': (0, 0, -1), 'r': (1, 0, 0), 'u': (0, 1, 0)},
    'direita':  {'f': (1, 0, 0), 'r': (0, 0, 1), 'u': (0, 1, 0)},
    'tras':     {'f': (0, 0, 1), 'r': (-1, 0, 0), 'u': (0, 1, 0)},
    'esquerda': {'f': (-1, 0, 0), 'r': (0, 0, -1), 'u': (0, 1, 0)},
    'cima':     {'f': (0, 1, 0), 'r': (1, 0, 0), 'u': (0, 0, 1)},     # olhando para cima, o alto do print fica para trás
    'baixo':    {'f': (0, -1, 0), 'r': (1, 0, 0), 'u': (0, 0, -1)},   # olhando para baixo, o alto do print fica para a frente
}


def achar(pasta):
    out = {}
    for nome in sorted(os.listdir(pasta)):
        base = nome.lower()
        if not re.search(r'\.(png|jpe?g|webp)$', base):
            continue
        for f in FACES:
            if base.startswith(f) and f not in out:
                out[f] = os.path.join(pasta, nome)
    falta = [f for f in FACES if f not in out]
    if falta:
        sys.exit('Faltam prints na pasta: ' + ', '.join(falta) + ' (os nomes começam com ' + ', '.join(FACES) + ')')
    return out


def quadrado(caminho):
    im = Image.open(caminho).convert('RGB')
    w, h = im.size
    s = min(w, h)
    x0, y0 = (w - s) // 2, (h - s) // 2
    return np.asarray(im.crop((x0, y0, x0 + s, y0 + s)), dtype=np.float32)


def main():
    args = [a for a in sys.argv[1:]]
    largura = None
    if '--largura' in args:
        i = args.index('--largura')
        largura = int(args[i + 1])
        del args[i:i + 2]
    if not args:
        sys.exit(__doc__ if __doc__ else 'Uso: python3 juntar-360.py <pasta com os 6 prints> [saida.png] [--largura 8192]')
    pasta = args[0]
    saida = args[1] if len(args) > 1 else os.path.join(pasta, '360.png')
    caminhos = achar(pasta)
    faces = {f: quadrado(caminhos[f]) for f in FACES}
    lados = sorted(set(a.shape[0] for a in faces.values()))
    if len(lados) > 1:
        print('Aviso: os prints têm tamanhos diferentes (' + ', '.join(map(str, lados)) + ' px); vale o menor para a conta da largura.')
    lado = lados[0]
    # 4 faces dão a volta: a largura natural é 4 vezes o lado de uma face (até 8192, o que o site usa no computador)
    W = largura or min(8192, 4 * lado)
    W -= W % 2
    H = W // 2
    print('Faces de %d px; a imagem 360° sai com %d x %d.' % (lado, W, H))
    out = np.zeros((H, W, 3), dtype=np.float32)
    lon = (np.arange(W, dtype=np.float64) + 0.5) / W * 2 * np.pi - np.pi       # -180° (atrás, à esquerda) a 180°
    passo = 256
    for y0 in range(0, H, passo):
        y1 = min(H, y0 + passo)
        lat = np.pi / 2 - (np.arange(y0, y1, dtype=np.float64) + 0.5) / H * np.pi
        LO, LA = np.meshgrid(lon, lat)
        # a direção de cada pixel: longitude 0 é a frente (-z), positiva para a direita (+x)
        dx, dy, dz = np.cos(LA) * np.sin(LO), np.sin(LA), -np.cos(LA) * np.cos(LO)
        best = np.full(LO.shape, -1.0)
        pick = np.zeros(LO.shape, dtype=np.int8)
        for k, f in enumerate(FACES):
            c = CAM[f]['f']
            d = dx * c[0] + dy * c[1] + dz * c[2]
            m = d > best
            best[m] = d[m]; pick[m] = k
        bloco = np.zeros(LO.shape + (3,), dtype=np.float32)
        for k, f in enumerate(FACES):
            m = pick == k
            if not m.any():
                continue
            c, img = CAM[f], faces[f]
            s = img.shape[0]
            vx, vy, vz = dx[m], dy[m], dz[m]
            depth = vx * c['f'][0] + vy * c['f'][1] + vz * c['f'][2]
            px = (vx * c['r'][0] + vy * c['r'][1] + vz * c['r'][2]) / depth      # -1 a 1 (a face mostra 90°)
            py = (vx * c['u'][0] + vy * c['u'][1] + vz * c['u'][2]) / depth
            fx = np.clip((px + 1) / 2 * s - 0.5, 0, s - 1)
            fy = np.clip((1 - py) / 2 * s - 0.5, 0, s - 1)
            x0 = np.floor(fx).astype(np.int32); y0i = np.floor(fy).astype(np.int32)
            x1 = np.minimum(x0 + 1, s - 1); y1i = np.minimum(y0i + 1, s - 1)
            ax = (fx - x0)[:, None]; ay = (fy - y0i)[:, None]
            top = img[y0i, x0] * (1 - ax) + img[y0i, x1] * ax
            bot = img[y1i, x0] * (1 - ax) + img[y1i, x1] * ax
            bloco[m] = top * (1 - ay) + bot * ay
        out[y0:y1] = bloco
    Image.fromarray(np.clip(np.round(out), 0, 255).astype(np.uint8)).save(saida, optimize=True)
    print('Pronto: ' + saida)


if __name__ == '__main__':
    main()
