# Khazaaen

Site em Next.js 16 (App Router) com duas animações independentes:

1. **Animação das shapes (homepage)**: imagens do arquivo que percorrem as linhas de quatro formas, desenhadas em canvas.
2. **Animação dos patterns (/patterns, footer e /about)**: padrões de bordado desenhados como grelhas de quadrados em SVG e animados com CSS. Usam o mesmo sistema os frisos do footer, presente em todas as páginas, e o mapa do hero da página About.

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

## 2. Animação dos patterns (/patterns, footer e /about)

Código em `components/stitch/`. Há três **playgrounds** para experimentar combinações: um em `/patterns`, para os padrões, um integrado no footer, para os frisos, e um em `/about`, para o mapa do hero.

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

### Frisos

Os frisos são faixas largas que repetem um motivo lado a lado. São usados no footer. Em `patterns.ts`, no objeto `friezes`, cada friso guarda só um motivo e o número de repetições:

```ts
diamonds: {
  repeat: 8,
  motif: [
    "...............................#",
    ...
  ],
},
```

Há três frisos, vindos do Figma ("Footer v3", Pattern 1…3):

| Friso | Motivo | Repetições |
| --- | --- | --- |
| `triangles` | 64 × 34 células | 4× |
| `diamonds` | 32 × 31 células | 8× |
| `sawtooth` | 11 × 27 células | 23× |

- As grelhas foram extraídas automaticamente das posições das células no Figma, não à mão.
- No Figma, o espaço entre células dos frisos era cerca de 40% da célula. Aqui seguem a mesma regra dos 25% dos outros padrões.
- No `sawtooth` do Figma, alguns dentes ficavam uma coluna mais afastados; aqui a distância é regular.

Usam-se como qualquer padrão: `<Stitch pattern="diamonds" className="w-full" />`. Com `w-full`, o friso ocupa toda a largura do contentor e escala com ela, mantendo sempre o mesmo número de repetições. Por isso, `--stitch-cell` não se aplica aos frisos.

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
| `order` | `radial`, `rows`, `columns`, `stitch`, `diagonal`, `random`, `mirror`, `tile` | Ordem pela qual as células aparecem:<br>• `radial`: do centro para fora;<br>• `rows`: linha a linha;<br>• `columns`: da esquerda para a direita, como um pano a ser bordado;<br>• `stitch`: em ziguezague, como uma agulha;<br>• `diagonal`: na diagonal;<br>• `random`: aleatória, mas sempre igual;<br>• `mirror`: grupos simétricos ao mesmo tempo;<br>• `tile`: num friso, cada motivo abre a partir do seu próprio centro, todos ao mesmo tempo (num padrão simples, é igual a `radial`). |
| `trigger` | `load`, `in-view`, `hover`, `loop` | Quando anima: ao carregar, ao entrar no ecrã (uma vez), com o rato por cima, ou em ciclo (vai e volta). |
| `duration` | ms (por defeito 1200) | Tempo entre a primeira e a última célula começarem a animar. |
| `cellDuration` | ms (por defeito 400) | Duração da animação de cada célula. |

### Como funciona

1. **`core.ts`** lê o texto do padrão (num friso, com o motivo já repetido) e calcula, para cada célula, um valor `o` entre 0 e 1: a sua posição na ordem escolhida. Células com a mesma posição animam juntas. O valor é normalizado, por isso a duração total não depende do tamanho do padrão. A ordem `random` usa um hash determinístico, que dá o mesmo resultado no servidor e no browser.
2. **`StitchSvg.tsx`** desenha um `<rect>` por célula e passa os valores ao CSS como variáveis (`--o`, `--stitch-duration`, etc.) e atributos (`data-effect`, `data-trigger`).
3. **`app/globals.css`** tem as animações. O atraso de cada célula é `--o × duration`. Os efeitos são `@keyframes`, e os triggers são seletores sobre os atributos: por exemplo, `hover` pausa enquanto o rato não está por cima.
4. **`Stitch.tsx`** é o componente a usar. Só o trigger `in-view` precisa de JavaScript no browser (`StitchInView.tsx`, com um `IntersectionObserver`). Todos os outros são só CSS e funcionam em Server Components.

Com `prefers-reduced-motion`, as animações são desligadas e o padrão aparece completo.

### Footer

`components/footer/Footer.tsx` é o footer do site (Figma "Footer v3"), incluído em `app/layout.tsx` e por isso presente em todas as páginas. Por agora é um protótipo:
- tem os textos do Figma, o campo de email, o botão de doação e os links;
- os links levam a `#` e o formulário não envia nada.

Recebe duas props:
- `pattern`: qual dos três frisos mostrar;
- `animation`: `effect`, `order`, `trigger`, `duration` e `cellDuration` do friso.

Os valores por defeito estão em `FOOTER_DEFAULTS`, no mesmo ficheiro.

O nome "KHAZAAEN" e o friso escalam com a largura do footer. O tamanho do nome usa unidades de container (`cqw`). O resto mantém os tamanhos do Figma a 1440px. Abaixo de 768px, o campo de email e o botão de doação ficam um por cima do outro.

Só existe o peso 500 da Mona Sans no projeto. Os textos que no Figma usam outros pesos (o "KHAZAAEN" e os botões) ficam por agora próximos do desenho, mas não iguais.

### Hero do About

`components/about/AboutHero.tsx`, na página `/about`. É um mapa da Palestina desenhado célula a célula sobre o mar e a terra da região (Figma "Frame 474"). Por agora só tem o mapa; os textos do Figma ainda não estão.

**Dados** (`components/about/map.ts`): uma única grelha de 192 × 113 células cobre o hero inteiro. Cada célula é um carácter:
- `.` mar;
- `-` terra;
- `#` Palestina, com 1.559 células.

A grelha foi extraída automaticamente do Figma: o mapa a partir das células desenhadas, e o mar e a terra a partir de uma captura da grelha sem os textos. Segue a regra dos 25%, tal como os frisos. No Figma o espaço era cerca de 33% da célula.

**Desenho:** um único SVG com três camadas.
- **Mar e terra:** são estáticos. Cada um é um único desenho feito de faixas por linha, preenchido com um padrão de quadrados. Assim evitam-se cerca de 20 mil elementos.
- **Mapa:** só esta camada anima. Usa o motor dos patterns (`getStitchGrid` em `core.ts`), por isso tem os mesmos efeitos, ordens e triggers. O trigger `in-view` usa o hook `useInView` de `StitchInView.tsx`.

**Tamanho:**
- **Largura:** a do ecrã, mas a célula nunca fica abaixo de `minCell` (em px). Abaixo disso o hero deixa de encolher e cortam-se os lados por igual, com o mapa sempre centrado.
- **Altura:** a proporção do Figma (1440 × 850), com no máximo a altura do ecrã (`100svh`).
- **Ecrãs largos e baixos:** quando a altura chega ao limite, o desenho inteiro encolhe até caber. O mapa nunca é cortado em cima nem em baixo. Nos lados que sobram, a grelha de mar e terra continua para fora (`BEYOND`), repetindo o tom da ponta de cada linha.
- **Exceção:** em ecrãs muito baixos, como um telemóvel deitado, manter o mapa inteiro tem prioridade sobre `minCell`, e a célula pode ficar abaixo do mínimo.

**Props:**
- `minCell`: tamanho mínimo da célula, em px;
- `animation`: `effect`, `order`, `trigger`, `duration` e `cellDuration` do mapa.

Os valores por defeito estão em `ABOUT_HERO_DEFAULTS`, no mesmo ficheiro.

### Playgrounds

São ferramentas de desenvolvimento. Os três usam os mesmos controlos, definidos em `components/stitch/controls.tsx`. Em ambos, qualquer mudança repete a animação.

- **Patterns:** `StitchPlayground.tsx`, na página `/patterns`. Mostra os seis padrões ao mesmo tempo e permite combinar efeito, ordem, trigger, tempos e tamanho de célula. Também mostra o código `<Stitch … />` correspondente, pronto a copiar.
- **Footer:** `components/footer/FooterPlayground.tsx`. É o footer real com uma barra de controlos por cima, em todas as páginas. Permite escolher o friso, o efeito, a ordem, o trigger e os tempos. Também mostra o código `<Footer … />` correspondente, pronto a copiar. O footer é recriado a cada mudança de página (`usePathname`), para o `in-view` voltar a funcionar em cada página.
- **Hero do About:** `components/about/AboutHeroPlayground.tsx`, na página `/about`. Os controlos ficam por baixo do hero. Permite escolher o efeito, a ordem, o trigger, os tempos e o tamanho mínimo da célula (`min cell`). Também mostra o código `<AboutHero … />` correspondente, pronto a copiar.

**Provisório:** os playgrounds do footer e do About saem do site quando as animações estiverem escolhidas.
- **Footer:** em `app/layout.tsx`, troca `<FooterPlayground />` por `<Footer … />`, com o código copiado da barra. Para manter o `in-view` em cada página, o footer passa para um `app/template.tsx`.
- **Hero do About:** em `app/about/page.tsx`, troca `<AboutHeroPlayground />` por `<AboutHero … />`, com o código copiado.
