# Tutorial: a imagem 360° de um mapa para o site

Com uma imagem 360° de um ponto do mapa, quem abre o trabalho no site arrasta para olhar em volta, como se estivesse
parado lá dentro (dá para virar para todos os lados e aproximar, mas não para andar). Uma imagem dessas mostra o mapa
inteiro daquele ponto, no lugar de várias fotos.

Este tutorial serve para fazer à mão ou para um sistema automático seguir: as medidas são exatas.

Arquivos desta pasta:
- `captura-360.lua`: põe a câmera do Roblox Studio nas 6 direções certas.
- `juntar-360.py`: junta os 6 prints numa imagem 360°.
- `exemplo-360.jpg`: como a imagem pronta deve ficar.
- `exemplo-print-frente.jpg`: como fica um dos 6 prints.

## 1. A imagem pronta (o que o site precisa)

| | |
|---|---|
| Formato | 360° equirretangular: a volta inteira na largura, do céu ao chão na altura |
| Proporção | exatamente 2 por 1 |
| Tamanho | 8192 x 4096 (o ideal); no mínimo 4096 x 2048 |
| A frente | o que deve aparecer primeiro fica no meio da imagem |
| O horizonte | na linha do meio da altura |
| Em cima e embaixo | a linha de cima é olhar reto para cima; a de baixo, reto para baixo |
| A câmera | parada num ponto só, sem inclinar para os lados |
| Interface | nenhuma: nada do Studio, nenhum ScreenGui, nada selecionado |
| Arquivo | PNG, sem perda |

Veja `exemplo-360.jpg`: a FRENTE no meio, a DIREITA a um quarto da largura para a direita, a ESQUERDA a um quarto para a
esquerda, e ATRÁS dividido nas duas beiras (elas se encontram quando a pessoa dá a volta).

## 2. Os 6 prints no Roblox Studio

Um 360° é feito de 6 prints tirados do mesmo ponto: frente, direita, trás, esquerda, cima e baixo (as faces de um cubo).
Cada um com campo de visão de 90°, e o `juntar-360.py` emenda os 6.

### Antes de começar
1. **A área 3D do Studio o maior possível.** Maximize a janela e feche os painéis do lado e de baixo. A nitidez do 360°
   depende da altura da área 3D. Com 2048 px de altura (uma tela 4K), o 360° sai com 8192 de largura, o ideal. Numa tela
   1080p, a área 3D tem uns 900 px e o 360° sai com uns 3600, mais mole.
2. **Nada na frente da câmera:**
   - nada selecionado (clique num lugar vazio);
   - sem as linhas e ferramentas do Studio;
   - sem ScreenGui (desligue o StarterGui, ou esconda a interface).
3. **Sem efeitos de tela que mudam com a direção da câmera,** que criam emendas entre os prints. Desligue
   DepthOfField, SunRays e Blur (em Lighting ou na câmera). ColorCorrection pode ficar. Se aparecer emenda perto de
   coisas muito claras, desligue também o Bloom.
4. **Nada se mexendo entre um print e outro:** partículas, água, personagens, a hora do dia.
5. **O ponto da câmera.**
   - A altura dos olhos de um personagem, uns 5 studs acima do chão, ou um pouco mais alto para ver mais.
   - Longe das paredes: a menos de uns 3 studs, a parede ocupa a vista toda.

### Os prints
1. Leve a câmera até o ponto e vire para o que deve aparecer primeiro no site (a frente).
2. Na barra de comandos (View > Command Bar), cole o conteúdo de `captura-360.lua` e aperte Enter. Ele guarda esse
   ponto e essa direção.
3. Rode `_G.Pano360("frente")`, tire o print da área 3D e salve como `frente.png`.
4. Repita para `"direita"`, `"tras"`, `"esquerda"`, `"cima"` e `"baixo"`, salvando cada um com o mesmo nome.
5. No fim, `_G.Pano360("fim")` devolve o campo de visão de antes.

O que conta em cada print:
- **Só a área 3D, inteira:** o botão Screenshot da aba View do Studio faz assim. Se o print for de outro jeito,
  recorte exatamente a área 3D. O `juntar-360.py` usa o quadrado do meio de cada print, então ele não pode estar mais
  cortado de um lado que do outro.
- **Tudo igual entre um print e outro:** não mexa na câmera, no zoom nem no tamanho da janela. Os 6 prints do mesmo
  tamanho.
- **Mais largo que alto (ou quadrado):** com o campo de visão em 90°, o quadrado do meio mostra exatamente 90° para
  cada lado.

Para um sistema automático, as 6 câmeras são estas:
- O ponto P e a direção da frente F, reta, sem inclinar.
- A câmera em `CFrame.lookAt(P, P + F) * giro`, com `FieldOfView = 90`, nesta ordem:

| Print | Giro |
|---|---|
| frente | `CFrame.Angles(0, 0, 0)` |
| direita | `CFrame.Angles(0, math.rad(-90), 0)` |
| tras | `CFrame.Angles(0, math.rad(180), 0)` |
| esquerda | `CFrame.Angles(0, math.rad(90), 0)` |
| cima | `CFrame.Angles(math.rad(90), 0, 0)` |
| baixo | `CFrame.Angles(math.rad(-90), 0, 0)` |

## 3. Juntar os 6 numa imagem 360°

Ponha os 6 prints numa pasta e rode:

```
python3 juntar-360.py pasta-dos-prints
```

Ele cria `360.png` dentro da pasta (com prints de 2048 px de altura, 8192 x 4096). Leva uns 15 segundos e precisa de
Python 3 com Pillow e numpy (`pip install pillow numpy`).

Outras opções:
- `python3 juntar-360.py pasta saida.png` escolhe o nome do arquivo.
- `--largura 4096` força uma largura.

## 4. Conferir antes de subir

Abra o `360.png` e confira cinco coisas:
1. A frente está no meio.
2. O horizonte está na linha do meio.
3. O céu está em cima e o chão embaixo.
4. **As emendas** (a cada quarto da largura e nas faixas de cima e de baixo) não aparecem. Uma coluna ou uma quina
   reta continua inteira de um print para o outro.
5. **Nada de interface,** seleção ou ferramenta do Studio.

Se aparecer emenda, a causa costuma ser uma destas:
- a câmera ou a janela mexeu entre os prints;
- um efeito de tela ficou ligado;
- um print saiu cortado diferente dos outros.

## 5. Subir no site

Suba o `360.png` pelo painel, como um trabalho comum ou como foto extra de um trabalho. O painel reconhece a proporção
2 por 1, marca a imagem como 360° e faz sozinho a miniatura do cartão, com a vista da frente. No site, o cartão ganha a
etiqueta 3D. A caixa "Imagens 2 por 1 são vistas 360°", logo abaixo da área de envio, vem marcada; desmarque só
para mandar uma foto comum que seja 2 por 1.

Um trabalho pode ter até 12 imagens na galeria. Dá para pôr vários pontos do mesmo mapa (a entrada, o meio, o alto de
uma torre) ou misturar 360° com fotos comuns. No devlog do trabalho (embaixo da galeria, na página dele), uma 360° também
entra pelo "+ Fotos" e vira a vista 360° no meio do texto.

## Se não ficar legal

- **Mole:** aumente a área 3D (prints mais altos). Se não der, dá para fazer uma versão com mais prints e um campo de
  visão menor (mais pixels em cada grau). Me avise que eu adapto os dois scripts.
- **Escuro ou claro demais em um dos lados:** era um efeito de tela ligado; desligue e tire de novo.
- **Torto:** a frente foi guardada com a câmera inclinada. O script já endireita, então rode o `captura-360.lua` de novo
  antes dos prints.
