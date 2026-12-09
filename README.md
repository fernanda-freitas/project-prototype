# Khazaaen

Site em Next.js 16 (App Router) com duas animações independentes:

1. **Animação das shapes (homepage)**: imagens do arquivo que percorrem as linhas de quatro formas, desenhadas em canvas.
2. **Animação dos patterns (/patterns)**: padrões de bordado desenhados como grelhas de quadrados em SVG e animados com CSS.

As duas animações não partilham código.

## Como correr

```bash
npm install
npm run dev     # http://localhost:3000
npm run build   # build de produção
```

Requer **Node 24**. Antes de `dev` e `build` correm sozinhos dois scripts (`predev` / `prebuild`), que importam ficheiros `.ts` diretamente, o que só funciona a partir dessa versão.

---

## 1. Animação das shapes (homepage)

Código em `components/path-gallery/`. A página `app/page.tsx` só renderiza `<PathGallery />`.

### O que se vê

1. **Preloader**: as imagens do círculo menor da forma 1 rodam devagar num anel 1,5× maior.
2. **Giro final**: o anel acelera um pouco, trava e encolhe até ao círculo. Cada imagem pousa no seu lugar, e o preloader passa a ser a forma.
3. **Entrada**: o resto da forma 1 aparece com fade, a partir do centro.
4. **Frase**: aparece no centro, linha a linha.
5. **Deslize**: enquanto uma forma está parada, as imagens deslizam devagar ao longo das linhas. Nunca param, nem durante as transições.
6. **Transição**: ao mudar de forma, cada imagem viaja até ao seu lugar na forma seguinte. As do centro partem primeiro, num efeito de ondulação (ripple). As imagens que só existem numa das formas aparecem ou desaparecem com fade.

Nas pesquisas internas, a forma muda com o seletor no canto inferior direito, que é **provisório**. Com `autoplay`, a forma muda sozinha a cada `holdMs`.

### Ficheiros

| Ficheiro | O que faz |
| --- | --- |
| `PathGallery.tsx` | Componente React: cria o canvas, a frase e o seletor, e arranca o motor. |
| `engine.ts` | O motor: carrega formas e imagens, calcula os layouts e corre a animação num loop `requestAnimationFrame`. É imperativo de propósito, para o React ficar fora do loop. |
| `config.ts` | **Todos os valores ajustáveis**: tempos, formas, frases, tamanhos e preloader. |
| `layout.ts` | Decide onde cada imagem fica em cada forma. É puro e determinístico. |
| `geometry.ts` | Lê os paths dos SVG e mede-os. Dá o ponto a uma dada distância ao longo de uma linha. |
| `drift.ts` | O deslize: quanto uma imagem andou ao longo da sua linha num dado momento. |
| `preloader.ts` | Encontra o círculo menor da forma 1 e calcula a curva do giro final. |
| `images.ts` | Lista das imagens com largura e altura. **Gerado**, não editar à mão. |
| `PathGallery.module.css` | Altura do palco, posição e animação da frase, seletor. |

### Como funciona

**Dados preparados no build.** Os scripts em `scripts/` correm antes de `dev` e `build`:
- `gallery-manifest.mjs` lê `public/gallery/img/` e gera `images.ts`, com o tamanho de cada imagem, sem ter de as abrir no browser.
- `gallery-shapes.mjs` lê os SVG de `public/gallery/svg/`, converte as curvas em pontos e escreve `public/gallery/shapes.json`. O browser recebe as linhas já medidas.

**Layout.** Ao abrir a página, o motor calcula onde fica cada imagem em cada uma das quatro formas, uma única vez:
- Há três cópias de cada imagem; uma imagem só se repete quando todo o arquivo já está em uso.
- Primeiro são ocupados os **pins** (cantos e cruzamentos de linhas), com imagens verticais por serem mais estreitas.
- Depois são preenchidos os troços entre eles (**runs**), com o espaçamento mínimo `gap`, e a sobra é distribuída para não haver buracos no fim de um troço.
- Cada imagem tenta ficar perto do lugar que ocupa nas formas vizinhas, para as transições serem curtas.
- As imagens afastam-se da frase.

**Escala.** O layout é calculado numa largura de referência de 1440px. Noutras larguras escala tudo junto (linhas, imagens, espaços e frase), como um zoom do browser, por isso as formas nunca se deformam. Abaixo de `minScale` (0,6) deixa de encolher e os lados da forma ficam cortados. A frase nunca fica abaixo de 16px.

**Altura.** O centro das formas fica no meio do primeiro ecrã. O palco cresce para baixo até ao fundo da forma mais alta, por isso a página faz scroll vertical. Nunca faz scroll horizontal.

**Imagens.** Passam pelo otimizador do Next (`/_next/image`), que as converte para WebP no tamanho que o ecrã precisa. Cada imagem aparece com fade assim que chega. A ordem de carregamento é esta: primeiro as do anel do preloader, depois as da forma 1, depois as restantes.

**Movimento reduzido.** Com `prefers-reduced-motion`, não há deslize nem giro, e as transições são instantâneas.

### Ajustar

Está tudo em `components/path-gallery/config.ts`:

- `GALLERY_CONFIG`:
  - `holdMs`: tempo de cada forma parada;
  - `transitionMs`: duração das transições;
  - `rippleRadius`: força do efeito de ondulação;
  - `driftSpeed`: velocidade do deslize;
  - `seed`: mudar este número baralha quais imagens vão para onde;
  - `background`: cor de fundo.
- `SHAPES`: ordem das formas, ficheiro SVG, frase e `scale` de cada forma.
- `LAYOUT`: tamanho das imagens, espaçamento, zoom das formas e mínimos de escala e de tamanho.
- `PRELOADER`:
  - `scale`: tamanho do anel;
  - `minMs`: tempo mínimo do anel;
  - `speed`: velocidade enquanto espera;
  - `spinMs` e `turn`: duração e amplitude do giro final;
  - `enterMs`: entrada do resto da forma.

**Trocar ou acrescentar imagens:** coloca os ficheiros (JPG ou PNG) em `public/gallery/img/` e reinicia `npm run dev`. Se o dev server já estiver a correr, usa `npm run gallery:manifest`.

**Trocar uma forma:** substitui o SVG em `public/gallery/svg/` e corre `npm run gallery:shapes`, ou reinicia `npm run dev`. O SVG pode ter só elementos `<path>`, sem grupos, círculos nem `transform`. Se `shapes.json` estiver desatualizado em relação a `config.ts`, aparece um aviso na consola.

### Verificar

A animação só se vê num browser real: corre `npm run dev`. O Chrome headless não anima o canvas de forma fiável.

---

## 2. Animação dos patterns (/patterns)

Código em `components/stitch/`. A página `/patterns` mostra um **playground** para experimentar combinações.

### O que é um pattern

Cada padrão de bordado é uma grelha de quadrados. Em `patterns.ts`, cada padrão é desenhado em texto: `#` é um ponto preenchido e qualquer outro carácter fica vazio.

```ts
star: [
  "....#.......#....",
  "....##.....##....",
  ...
],
```

Há seis padrões, vindos das frames "Shape 1"…"Shape 6" do Figma: `star`, `rays`, `lattice`, `weave`, `chain` e `medallion`. Regras da grelha:
- as células são quadradas;
- o espaço entre células é sempre 25% da célula;
- não há cantos arredondados.

Para criar um padrão novo, acrescenta uma entrada em `patterns.ts`. Todas as linhas têm de ter o mesmo comprimento; se não tiverem, dá erro.

### Usar

```tsx
import { Stitch } from "@/components/stitch/Stitch";

// Estático
<Stitch pattern="medallion" />

// Animado
<Stitch pattern="star" effect="pop" order="radial" trigger="in-view" duration={1200} cellDuration={400} />
```

- **Tamanho**: definido pela variável CSS `--stitch-cell`, o lado de uma célula. Por defeito é `clamp(4px, 1vw, 6px)`. Pode ser mudado em qualquer elemento pai, por exemplo `className="[--stitch-cell:15px]"`.
- **Cor**: o SVG usa `currentColor`, por isso segue a cor do texto, por exemplo `className="text-red-700"`.
- **Acessibilidade**: com `title`, o padrão é anunciado como imagem. Sem `title`, fica decorativo e escondido dos leitores de ecrã.

### Opções de animação

Sem `effect`, o padrão é estático. Com `effect`, cada célula anima com um atraso que depende da sua posição na ordem escolhida.

| Prop | Valores | O que faz |
| --- | --- | --- |
| `effect` | `fade`, `pop`, `spin`, `steps` | Como cada célula aparece: fade, cresce com ressalto, roda enquanto cresce, ou aparece de uma vez. |
| `order` | `radial`, `rows`, `stitch`, `diagonal`, `random`, `mirror` | Ordem pela qual as células aparecem:<br>• `radial`: do centro para fora;<br>• `rows`: linha a linha;<br>• `stitch`: em ziguezague, como uma agulha;<br>• `diagonal`: na diagonal;<br>• `random`: aleatória, mas sempre igual;<br>• `mirror`: grupos simétricos ao mesmo tempo. |
| `trigger` | `load`, `in-view`, `hover`, `loop` | Quando anima: ao carregar, ao entrar no ecrã (uma vez), com o rato por cima, ou em ciclo (vai e volta). |
| `duration` | ms (por defeito 1200) | Tempo entre a primeira e a última célula começarem a animar. |
| `cellDuration` | ms (por defeito 400) | Duração da animação de cada célula. |

### Como funciona

1. **`core.ts`** lê o texto do padrão e calcula, para cada célula, um valor `o` entre 0 e 1: a sua posição na ordem escolhida. Células com a mesma posição animam juntas. O valor é normalizado, por isso a duração total não depende do tamanho do padrão. A ordem `random` usa um hash determinístico, que dá o mesmo resultado no servidor e no browser.
2. **`StitchSvg.tsx`** desenha um `<rect>` por célula e passa os valores ao CSS como variáveis (`--o`, `--stitch-duration`, etc.) e atributos (`data-effect`, `data-trigger`).
3. **`app/globals.css`** tem as animações. O atraso de cada célula é `--o × duration`. Os efeitos são `@keyframes`, e os triggers são seletores sobre os atributos: por exemplo, `hover` pausa enquanto o rato não está por cima.
4. **`Stitch.tsx`** é o componente a usar. Só o trigger `in-view` precisa de JavaScript no browser (`StitchInView.tsx`, com um `IntersectionObserver`). Todos os outros são só CSS e funcionam em Server Components.

Com `prefers-reduced-motion`, as animações são desligadas e o padrão aparece completo.

### Playground

`StitchPlayground.tsx` (página `/patterns`) é uma ferramenta de desenvolvimento. Mostra todos os padrões ao mesmo tempo e permite combinar efeito, ordem, trigger, tempos e tamanho de célula. Qualquer mudança repete a animação. Também mostra o código `<Stitch … />` correspondente, pronto a copiar.
