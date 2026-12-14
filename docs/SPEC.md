# Garatuja — especificação do produto

Aplicação web de desenho para alunos dos 4 aos 11 anos, com as funcionalidades do Tux Paint,
pensada para **ilustrar textos narrativos e informativos escritos pelas crianças** e para
**animar** os desenhos. Nome, mascote («Pingo», uma gota de tinta), arte e sons são originais:
não se copia nome, pinguim, ícones, carimbos nem sons do Tux Paint.

Contratos de código: `src/core/types.ts` (fonte de verdade).

## 1. Princípios (da Sebenta do professor, modelo MEM)

Regras de produto — não são negociáveis por conveniência técnica.

1. **Autoria da criança.** Cada trabalho tem título, autor e «Para quem é?». Sem IA generativa,
   sem «completar o desenho». Os carimbos existem (paridade), mas a criança pode criar **os seus
   próprios carimbos** a partir do que desenhou.
2. **O texto é da criança e vem primeiro.** Cada página tem um campo «O meu texto»; a ilustração
   acompanha o texto. A faixa junto da folha mostra o texto da página durante o desenho. A app nunca fornece textos nem temas.
3. **Circuito completo: produzir → trabalhar em cooperação → comunicar.** Modo «Apresentar à turma»
   (ecrã inteiro), impressão/exportação para jornal, livro ou cartaz, e comentários dos colegas
   apenas qualitativos («Gostei…», «Pergunto…», «Sugiro…»).
4. **Sem recompensas.** Proibido: pontos, estrelas, medalhas, níveis, streaks, rankings, confetes
   de «parabéns», avaliação automática do desenho.
5. **O erro é reparável.** Desfazer/refazer sempre visíveis; avisos em âmbar, concretos, nunca
   vermelhos nem sonoros por defeito. A gravação automática preserva as duas versões em caso de conflito.
   Se falhar, mantém o desenho em memória e oferece nova tentativa ou um ficheiro `.garatuja`.
6. **Autonomia.** Interface estável e previsível, utilizável sem o professor e sem saber ler:
   ícone + palavra em todos os botões, linha de ajuda do Pingo, leitura em voz alta opcional.
7. **Inclusão no contexto comum.** Os apoios (interface simples/completa, clique fixo, cursor
   grande, alto contraste, mão esquerda, maiúsculas e teclado no ecrã) são opções da mesma ferramenta, escolhidas
   livremente; nunca um «modo para quem tem dificuldades», nunca cores de semáforo.
8. **Ambiente fechado e privado.** Tudo fica no dispositivo (IndexedDB). Zero pedidos de rede em
   execução, zero contas, zero telemetria, zero ligações externas. Funciona offline (PWA).
9. **Som por opção.** Desligado por defeito; um botão visível liga-o.
10. **Cor nunca é a única semântica.** Estados selecionados mudam forma/contorno; as cores têm nome.

## 2. Modelo mental

- Um **trabalho** (`ProjectRecord`) é uma lista de **páginas**. Uma página = um desenho + o texto
  que ilustra + legendas editáveis.
- Uma página só → desenho simples. Várias páginas → **história** (livro) ou **animação**: é o
  mesmo objeto visto de duas maneiras («Ler» mostra página + texto; «Animar» passa as páginas depressa).
- O bitmap da página é **opaco** (1600×1200, 4:3). O papel fica guardado à parte para a borracha.
- Acima do bitmap ficam o desenho-guia do modelo (opcional), os textos e as legendas vetoriais, a sobreposição de pré-visualização,
  e papel vegetal (página anterior a ~25 %) quando ligado.
- Uma página criada com um modelo de banda desenhada guarda as suas **vinhetas** (retângulos arredondados, com
  cantos de 48 px de raio no máximo; os modelos usam 18 px).
  Cada gesto fica dentro da vinheta onde começa. A escolha de desenhar por cima das vinhetas pertence à página.

## 3. Ecrã principal (disposição herdada do Tux Paint, por ser previsível)

```text
Marca · Dados do trabalho · Páginas · O meu texto · Animar · Ler · Apresentar
Ferramentas em duas colunas  │                    │ Tamanhos e categorias
Desfazer / Refazer           │    Folha (4:3)      │ Opções com deslocamento
Novo / Abrir                 │ Faixa de texto     │
Guardar / Imprimir           │ recolhível         │
Cores com nome · Conta-gotas · Misturar cor
Pingo · Ouvir · Som · Definições
```

- Com a faixa recolhida, a folha mede pelo menos 740 × 555 a 1366 × 768 e 620 × 465 a 1024 × 768.
  Com a faixa aberta, mede pelo menos 700 × 525 e 580 × 435, respetivamente. A 1920 × 1080,
  mede pelo menos 1100 × 825 nos dois estados. O ecrã principal cabe na janela nestes três formatos.
- A faixa mostra até duas linhas do texto da página com reticências quando falta espaço. Tocar abre o editor.
  A escolha de recolher a faixa fica no dispositivo. Uma miniatura com texto tem um ícone.
- Em retrato, a folha usa até 55% da altura da janela nos tablets. Aos 390 × 844, mede pelo menos
  330 × 247,5 px. Os mínimos a 768 × 1024, 810 × 1080 e 834 × 1194 são, respetivamente,
  740 × 555 px, 780 × 585 px e 800 × 600 px. A 1280 × 800, são 700 × 525 com a faixa
  aberta e 740 × 555 com a faixa recolhida.
- Em paisagem, a grelha dos carimbos deixa três filas visíveis a 1366 × 768 e duas a 1024 × 768.
  Os seis tamanhos ficam em duas filas de três, sem o título Tamanho, as transformações noutra fila e a rotação
  livre usa um controlo compacto. Em retrato e nos ecrãs estreitos, os seis tamanhos cabem numa fila.
- As opções em retrato têm duas filas de escolhas de pelo menos 56 px quando há escolhas suficientes.
  As faixas de ferramentas e opções podem deslocar-se na horizontal. A página pode deslocar-se
  na vertical, com Desfazer, Refazer, Novo, Abrir e Guardar na faixa de ferramentas fixa ao percorrer.
  Os controlos dos carimbos ficam acima da grelha. Os rótulos dos botões quebram entre palavras ou
  junto de um hífen.
- Os botões têm pelo menos 48 × 48 px. Onde há espaço, os controlos principais têm 56 px ou mais.
- Os diálogos com ações fixas reservam uma zona para os botões. A grelha desloca-se numa zona própria e
  cada cartão pode ficar inteiramente visível.
- Conta-gotas e Misturar cor ficam sempre visíveis ao deslocar as amostras da paleta.
  Num telemóvel, a paleta fica acima das opções da ferramenta. Misturar cor abre um seletor com amostras de matiz, tons claros e escuros e uma poça de tinta.
  Cada toque acrescenta uma gota de tinta vermelha, amarela, azul, branca ou preta.
  Usar esta cor aplica o resultado e guarda-o entre as seis últimas de As minhas cores.
- A interface simples esconde Linhas e Mover, filtra as escolhas por nível e aumenta os botões de ferramentas. A opção Mão esquerda espelha as colunas em paisagem.
- O cartão do trabalho abre Título, Autor e Para quem é?. A galeria em Abrir abre trabalhos guardados, exporta a folha atual para PNG e importa ou exporta `.garatuja`.
  Usar como modelo cria um trabalho cujo papel é a primeira ilustração do trabalho escolhido.
- Tipografia da interface: **Andika** (SIL, feita para leitores iniciais), empacotada localmente.
- Direção visual: «mesa de ateliê» — fundo creme, peças arredondadas e gordas, ícones a duas cores,
  sombra curta; a folha é a protagonista. Sem gradientes berrantes nem estética de jogo.
- Teclado: tudo operável (roving tabindex nas barras), foco bem visível, atalhos Ctrl+Z / Ctrl+Y.
- `prefers-reduced-motion` respeitado.

## 4. Ferramentas (paridade com o Tux Paint)

| Ferramenta | id | Conteúdo |
| --- | --- | --- |
| Pintar | `paint` | ≥ 20 pincéis (`BrushDef`): redondo, quadrado, caligrafia, giz, lápis de cera, aguarela, spray, marcador, pontilhado, direcionais (seta, pegadas), animados (cintilante), pressão da caneta e 5 tamanhos. Espaçamento em três passos na interface completa |
| Carimbo | `stamp` | Pesquisa por nome ou categoria, mesmo sem acentos. Inclui Na ilha, Fundo do mar, Matemática, Pessoas de corpo inteiro e Os meus carimbos. Seis tamanhos de 60 a 640 px, espelho, inversão, rotação e carimbos tingíveis. |
| Linhas | `lines` | reta com qualquer pincel e o espaçamento escolhido em Pintar; Shift = ângulos de 15° |
| Formas | `shapes` | quadrado, retângulo, círculo, elipse, triângulo, pentágono, hexágono, octógono, losango, estrelas 5/6 pontas, coração, seta; cheio/contorno; do centro/do canto; rodar |
| Texto | `text` | Blocos editáveis com quatro letras, cinco tamanhos e contorno opcional. **Mover texto** permite arrastar sem abrir o editor. As setas movem o bloco selecionado. Tocar num texto permite corrigi-lo ou apagá-lo. A escrita livre ajusta a posição à folha. Nas zonas de escrita, a posição e a mudança de linha seguem o modelo. |
| Legenda | `label` | texto que continua editável (mover, reescrever, apagar). Em clique fixo, Só texto e Narrador abrem ao primeiro toque numa zona livre. Mover uma legenda ou a sua pega continua a usar dois cliques. Pronto mantém aberto o campo se o texto exceder a folha e liberta a seleção quando a edição é aceite; **seta de legenda** e **número** para esquemas de texto informativo; **balões** de fala/pensamento/grito para narrativa. **Largura do balão** (Estreito, Largo, Muito largo) aparece para os balões e para o Narrador: o texto muda de linha a 1, 1,7 ou 2,6 vezes a largura de sempre, até 80 % da largura da folha e sem o balão sair dela. Aplica-se ao balão novo, ao selecionado e ao que está a ser escrito. O painel segue a regra descrita abaixo da tabela |
| Encher | `fill` | sólido, gradiente linear, radial, padrões, Pincel com cinco tamanhos, limitado à zona tocada e Apagar zona para repor o papel; tolerância que respeita linhas do modelo |
| Magia | `magic` | ≥ 60 efeitos (`MagicEffect`) em 5 categorias: pintar, cor, distorcer, padrões, página inteira |
| Borracha | `eraser` | redonda/quadrada, 5 tamanhos; repõe o papel |
| Mover | `move` | recortar um retângulo ou um laço, mover/aumentar/rodar/duplicar; **guardar como carimbo** |
| Desfazer / Refazer | — | ≥ 30 alterações de bitmap de folha inteira na página ativa. Orçamento global de 168 MiB e prioridade à página ativa. |
| Novo | — | cor do papel + modelos estruturais (liso, linhas, quadriculado, banda desenhada com 1, 2, 3, 4 ou 6 vinhetas, 1 em cima e 2 em baixo, 2 em cima e 1 em baixo e 3 tiras, esquema com legendas, ciclo, linha do tempo, cartaz) e cenários |
| Abrir | — | galeria com miniaturas; apagar (com confirmação e «anular»); diapositivos; importar/exportar |
| Guardar | — | automático + botão explícito (dá confiança); nunca pede nome de ficheiro |
| Exportar | — | Escolha entre o trabalho completo em `.garatuja` e uma imagem PNG da página atual. O rascunho segue apenas no trabalho completo. |
| Imprimir | — | página (desenho + texto), livro inteiro; pode ser desligado pelo professor |

**Painel da Legenda.** O painel mostra a letra, o tamanho, o tipo, a cor e a largura, e segue uma regra única:

- Sem legenda selecionada, mostra as escolhas da criança, e uma escolha altera-as. A legenda seguinte nasce com elas.
- Com um balão ou um Narrador selecionado, mostra as escolhas dessa legenda. Uma escolha altera a legenda e passa a ser a última escolha da criança.
- Com uma legenda sem caixa selecionada (Só texto, Legenda com seta, Número), acontece o mesmo, mas a largura que o painel guarda é a última escolhida pela criança, porque estas legendas não têm largura.
- Uma legenda a ser escrita conta como selecionada, seja nova, aberta com Escrever ou reaberta por Desfazer ou Refazer.
- Ao largar a legenda, o painel volta às escolhas da criança no mesmo instante. Larga-se com um toque numa zona livre, Pronto, Cancelar, Apagar legenda, Colar na folha, outra página ou outra ferramenta.
- Ao mudar de tipo, uma legenda sem caixa que passa a ter caixa recebe a largura da criança. Entre dois tipos com caixa, mantém a sua. Ao perder a caixa, perde a largura.
- Se a legenda não puder receber uma escolha por não caber na folha, o painel volta a mostrar a legenda como está e a escolha da criança não muda.

Magia — lista mínima: arco-íris, cintilar, desfocar, esborratar, clarear, escurecer, giz, blocos,
negativo, tingir, pingar, banda desenhada, espelho, virar, relva, tijolos, flor, espuma,
ondulações, ondas, caleidoscópio, mosaico, ruído, neve, chuva, carris, arte de fios, azulejo de
vidro, caligrafia, TV, relevo, contornos, silhueta, deslocar, lupa, perspetiva, puzzle, confetes,
olho de peixe, metal, luz, tornado, xadrez, pontilhismo, meio-tom, dessaturar, sépia, remover cor,
manter cor, pixelizar, aguada, estrelas, bolhas, teia, folhas, nuvens, simetria (2/4/8 eixos),
padrão repetido, redemoinho, vento. Espelho e Virar invertem toda a folha e são reversíveis.
Dobrar ao meio e Dobrar de cima refletem uma metade sobre a outra. Nos efeitos com pincel e modo de folha
inteira, o interruptor Em toda a folha fica junto dos tamanhos.

## 5. Páginas, livro e animação

- Tira de páginas: adicionar, duplicar, apagar (com anular), reordenar por arrastar ou por botões.
  **Adicionar** abre o diálogo **Página nova**. A primeira escolha, grande e já focada, é **Igual a esta**: copia o
  papel, o desenho-guia e as vinhetas da página atual (sem o desenho) e mostra a miniatura desse papel. Por baixo,
  **Ou escolhe outro papel** traz o seletor de cor do papel e de modelo do diálogo Novo e o botão **Criar página**,
  para o mesmo trabalho ter uma capa lisa e páginas com disposições diferentes. O seletor abre na última escolha
  mas não rola até ela, para «Igual a esta» ficar à vista.
- **Escrita nos modelos.** O filtro **Com espaço para escrever** reúne modelos com zonas de escrita. Com Texto ativo, as guias tracejadas assinalam essas zonas e desaparecem na exportação. Um toque em qualquer ponto da caixa do título centra o texto na capa. Um toque numa linha escolhe a primeira linha do parágrafo. A escrita ajusta o tamanho da letra e avisa quando já não cabe. Um parágrafo termina antes da próxima linha ocupada. **Texto livre** e o arrastamento desligam o bloco da guia.
- **Vinhetas.** Numa página de banda desenhada, Pintar, Linhas, Formas, Carimbo, Encher, Borracha, Texto e os
  pincéis de Magia ficam dentro da vinheta onde o gesto começa, incluindo os cantos arredondados. A
  pré-visualização mostra o mesmo corte. Na margem não há pré-visualização. O Texto muda de linha na moldura da
  vinheta e o bloco sobe à medida que cresce. Se não couber inteiro na vinheta, o campo fica aberto com o aviso
  «Não cabe na vinheta. Escolhe uma letra mais pequena.» e nada é pintado. O Texto mede a tinta de cada linha,
  incluindo o que sai da caixa da linha (a cauda de um j manuscrito), e desloca o bloco o necessário para ela
  ficar dentro da moldura e fora dos cantos. Só quando isso não é possível o aviso diz «O canto da vinheta corta
  o texto.» Um texto cancelado ou guardado em rascunho volta à vinheta onde foi começado. Um rascunho sem
  vinheta de origem vai para a vinheta de contorno mais próximo. Os píxeis exteriores são repostos depois de cada amostra do
  ponteiro, para os efeitos que leem o desenho darem o mesmo resultado em qualquer navegador. Legenda, Mover e os
  efeitos de Magia em toda a folha continuam a atuar sobre a folha inteira: um balão pode sair da vinheta e um
  recorte pode passar de uma vinheta para outra. Um gesto que começa na margem ou entre vinhetas não pinta e o
  Pingo explica porquê. **Organizar → Dentro da vinheta** desliga e volta a ligar esta regra na página atual. A
  escolha fica guardada com a página, acompanha Duplicar página e não passa para as páginas novas.
  Usar como modelo mantém as vinhetas e volta a ligar a regra. As páginas de banda desenhada guardadas por uma
  versão anterior não têm vinhetas registadas e continuam sem recorte.
- **Papel vegetal**: mostra a página anterior esbatida (e opcionalmente a seguinte).
  A app compara cada página com o seu papel e guia. Os píxeis que coincidem ficam transparentes e a folha atual mantém as suas cores onde não há marcas.
- **Animar**: reproduz as páginas em ciclo; velocidade em 3 passos (devagar/normal/depressa) com
  nome e ícone (caracol, gato, lebre); exporta **GIF** e **vídeo WebM**.
- **Apresentar à turma**: ecrã inteiro, página + texto grande, setas grandes, teclado/clicker;
  o avanço percorre primeiro o texto da página por ecrãs. No fim, painel de comentários «Gostei / Pergunto / Sugiro» (texto livre, com nome de quem diz).
- **Ler/Imprimir como livro** tem capa tipográfica com título, autor, destinatário e turma, quando definida.
  Cada ilustração aparece junto do seu texto. Ler mostra a miniatura enquanto prepara a imagem completa.
  O livro impresso usa letra de 16 a 18 pt consoante o comprimento do texto. A capa usa 36 pt no título e 20 pt no autor. O rodapé acompanha o fim do texto.
  Um trabalho de uma página sem título nem autor começa na própria página.
- **Abrir → Diapositivos** permite selecionar trabalhos pela ordem em que a turma os vai ver.
  O leitor em ecrã inteiro passa por todas as páginas e mostra o título e autor de cada trabalho.
  As setas, o teclado e o avanço automático percorrem o texto por ecrãs antes de mudar de página.
  Anterior regressa ao fim do texto da página precedente. O limite de navegação combina a página
  e a posição do texto. O avanço automático tem três velocidades e para depois do último ecrã de texto.
- O ficheiro `.garatuja` leva um ou mais trabalhos para outro dispositivo, com páginas, texto, legendas e comentários. Abrir importa os ficheiros atuais e os trabalhos individuais do formato v1.
  Cada página pode levar os campos opcionais `panels` e `panelClip`. O número da versão mantém-se: uma Garatuja
  anterior abre o ficheiro e ignora esses campos. A importação avalia cada vinheta já arredondada ao píxel e
  recusa as que ficam fora da folha, as que têm medidas inválidas ou menos de 48 px de lado, e mais de 24 por
  página. Um raio de canto superior a 48 px é reduzido para 48 px, na importação, ao abrir uma página guardada e
  nas vinhetas declaradas por um modelo. As legendas podem levar o campo opcional `width` e o rascunho de texto o campo opcional `anchor`,
  validados da mesma forma. Numa página com o recorte ligado, a importação recusa um `anchor` fora de todas as
  vinhetas. Um balão com `width` que não caiba na folha em nenhuma posição perde esse campo e volta a estreito.
  Um balão com `width` cujo contorno pintado (forma, pontas do grito, traço, curvas da cauda e bolhas do
  pensamento) saia da folha é reposto dentro dela ao importar. As legendas sem `width` ficam onde o ficheiro as tem.

## 6. Área do professor

A porta do adulto exige premir durante 3 s e escrever por extenso a resposta a uma soma de dois números
de 23 a 47. O professor pode configurar um PIN local opcional de quatro algarismos. A aplicação guarda
um hash com salt. Para repor um PIN perdido, é preciso limpar os dados do site no navegador.

O professor pode remover o PIN na área do professor. Pode ocultar Carimbo, Magia, Texto, Legenda,
Mover, Formas, Linhas e Encher. As restrições aplicam-se às interfaces Simples e Completa e são
partilhadas pelos separadores. A ajuda e as instruções de carimbos refletem as ferramentas permitidas.
A mudança de língua atualiza o texto e os rótulos acessíveis da mesa.

O professor pode exportar os trabalhos com as alterações atuais, mesmo quando a gravação falha.
Se uma versão em memória e uma revisão posterior guardada coexistirem, a exportação inclui ambas.
A versão em memória recebe o sufixo «(cópia)». Abrir e Duplicar dão prioridade ao rascunho local.
Apagar um trabalho aberto descarta o rascunho e envia a revisão guardada para a reciclagem.
A exportação exclui a reciclagem e mostra o progresso. Quando o arquivo excede 160 MiB, apresenta
volumes `.garatuja` importáveis individualmente. Um trabalho maior do que um volume divide-se nas
fronteiras entre páginas.
A eliminação exige escrever APAGAR (DELETE na interface em inglês). Aceita espaços antes e depois da palavra. Limpa os trabalhos, carimbos,
reciclagem, rascunhos de recuperação e definições.

Opções: interface
simples/completa por defeito, som, leitura em voz alta, só maiúsculas, permitir imprimir,
permitir importar ficheiros, clique fixo, cursor grande, alto contraste, mão esquerda, teclado no ecrã, língua
(pt-PT / en), nome da turma, exportar todos os trabalhos, apagar dados do dispositivo.

O teclado no ecrã é opcional e também está nas definições da criança. A disposição pode ser
alfabética ou QWERTY. Texto, Legenda, O meu texto, os dados do trabalho e os comentários aceitam
rato, toque e teclado físico. O teclado no ecrã tem teclas de pelo menos 48 px, maiúsculas, vogais acentuadas,
cedilha, algarismos, pontuação incluindo os sinais do discurso direto, «º», «ª», hífen, espaço, apagar e nova linha nos campos com várias linhas.
Na folha, o teclado muda de posição para deixar o campo e as ações visíveis.
Nos ecrãs estreitos, a tecla «á ç 123» dá acesso a acentos, números e sinais.
Só maiúsculas aplica-se à interface e ao texto introduzido enquanto a opção está ativa. Os caracteres já escritos conservam a grafia no editor e em todas as saídas. Ctrl+Z dentro de um campo usa o histórico desse campo.

## 7. Arquitetura

- Vite + TypeScript estrito, **sem framework de UI** (DOM + pequeno `h()`), CSS com variáveis.
- Sem dependências de execução além de fontes e (se necessário) um codificador GIF pequeno.
- `src/core/` motor (superfície, ponteiro, histórico por diferenças de retângulo sujo, páginas,
  armazenamento IndexedDB, som WebAudio sintetizado, i18n).
- `src/tools/*.ts`, `src/brushes/*.ts`, `src/magic/*.ts`, `src/stamps/*`, `src/starters/*.ts`:
  um plug-in por ficheiro, descoberto por `import.meta.glob(..., { eager: true })`.
- `src/ui/` casca, painéis, diálogos. `src/features/` páginas, animação, apresentação, galeria,
  professor.
- Texto visível: sempre `L10n` (`pt` obrigatório em pt-PT AO90, `en` de recurso). Nunca strings soltas.
- Os separadores com o mesmo trabalho detetam alterações por BroadcastChannel. Um separador limpo recarrega
  a versão nova. A gravação compara a versão dentro da transação do IndexedDB e cria um trabalho com o sufixo
  «(cópia)» se outro separador já tiver guardado. Ao expirar o prazo de Anular, uma eliminação
  confirma a revisão dentro da transação. Se o trabalho mudou, mantém-no na galeria e avisa.
  As definições são gravadas por campo. As alterações chegam aos restantes separadores.
- Antes de guardar, tirar uma cópia da folha, mudar de ferramenta ou página, abrir um ecrã ou sair
  do separador, o motor assenta os gestos pendentes. Um texto que excede a folha é guardado como
  rascunho da página e volta ao campo de edição quando a página é reaberta. Escape cancela a edição.
  Desfazer cancela primeiro qualquer gesto pendente ou edição na folha. Refazer pode reabrir a escrita
  cancelada por Desfazer. Escape e Cancelar continuam a oferecer recuperação pelo histórico.
  Cada sessão com alterações em O meu texto acrescenta um passo ao histórico da página. Os dados do
  trabalho têm um histórico comum ao livro. Desfazer escolhe o passo mais recente entre esse histórico
  e o da página ativa. Carimbo, Encher sem degradé e Magia de folha inteira terminam com um toque,
  também em clique fixo.
- O primeiro traço prepara o PNG e grava um rascunho em IndexedDB antes da gravação automática.
  A publicação do trabalho usa uma transação separada da escrita do rascunho. Se a página fechar
  durante a publicação, o arranque seguinte pode recuperar o rascunho. Se a publicação continuar a falhar, a mesa abre o rascunho ativo e mantém um aviso com nova tentativa e exportação. Os rascunhos de outros trabalhos continuam disponíveis na galeria.
- Se faltar espaço para guardar, a criança pode mudar de página ou começar outro trabalho. A
  versão em memória continua disponível na galeria e no ficheiro de recuperação. O aviso de
  gravação mantém-se até a gravação das alterações. A folha inicial intacta fica fora da galeria.
- O histórico guarda diferenças RGB reversíveis por XOR no retângulo alterado. Trinta substituições de bitmap
  de 1600 × 1200 ocupam 164,8 MiB, mesmo com píxeis aleatórios. O orçamento inclui Desfazer e Refazer e liberta
  primeiro o histórico das páginas inativas menos recentes. Apagar uma página ou trocar de trabalho liberta o
  histórico correspondente. Uma troca entre duas cores lisas guarda as duas cores num passo reversível.
- Testes: Vitest (lógica pura: enchimento, histórico, geometria, armazenamento) e Playwright
  (fluxos reais em Chromium). `npm run check` = typecheck + lint + unit + build; `npm run e2e`.
- Desempenho: traço sem atraso percetível num Chromebook; enchimento de página inteira < 150 ms;
  usa-se o p95 do benchmark de Chromium a 4×. Efeitos de página inteira < 500 ms.

## 8. Feito quando

- Todas as ferramentas da tabela funcionam com rato, toque e caneta, e têm teste e2e.
- Um aluno de 5 anos consegue desenhar, mudar de cor, desfazer e encontrar o desenho no dia seguinte
  sem ler; um aluno de 10 anos consegue fazer um livro de 4 páginas com texto, um esquema legendado
  e uma animação de 8 páginas exportada em GIF.
- Zero pedidos de rede após o carregamento; funciona offline.
- `npm run check` e `npm run e2e` passam.

## Alterações ao contrato

- `ChoiceItem.level` é opcional. Permite que o painel aplique o modo simples também aos pincéis e efeitos alojados numa ferramenta.
- `OptionSpec.shared` é opcional nas escolhas. Pintar e Linhas partilham a seleção de pincel.
- `BrushDef.extent` é opcional. Dá ao histórico a margem necessária para pincéis que pintem além da área habitual.
- `BrushDab.speed` é opcional. Dá a velocidade suavizada do ponteiro aos pincéis sensíveis ao movimento (fita, caneta).
- `BrushDef.segment` permite preencher um segmento contínuo. O pincel Quadrado usa-o para suavizar as bordas em curvas.
- `Tool.tapOnly` identifica as ações que terminam com um único toque mesmo quando clique fixo está ativo.
- `Tool.flushPending` assenta o estado que sobrevive ao fim de um gesto antes de sair da ferramenta ou copiar a folha.
- `Tool.updatePending` redesenha uma pré-visualização que aguarda outro gesto depois de uma alteração de cor ou opção.
- `ChoiceItem.hint`, `BrushDef.hint` e `WorkAction.hint` alimentam a linha de ajuda do Pingo.

- `Tool.hasPendingEdit` e `Tool.undoPendingEdit` permitem cancelar escrita aberta sem tocar no último passo confirmado.
- `PagePanel` descreve uma vinheta: um retângulo da folha com raio de canto `r`.
- `StarterDef.panels` é opcional. Devolve as vinhetas de um modelo, nas mesmas coordenadas da moldura que `foreground` desenha.
- `PageRecord.panels` é opcional. Guarda as vinhetas da página para o motor limitar cada gesto à vinheta onde começa.
- `PageRecord.panelClip` é opcional. O valor `false` regista que a criança desligou Dentro da vinheta nessa página. A ausência do campo significa que a regra está ligada.
- `LabelObject.width` é opcional (`'wide'` ou `'wider'`). Regista a Largura do balão escolhida para um balão ou para a caixa do Narrador. A ausência do campo é a largura estreita de sempre, por isso as legendas existentes não mudam.
- `StarterDef.writingAreas` define os espaços de escrita guardados com a página. `LabelObject.writing` identifica os blocos de Texto e conserva largura, alinhamento, entrelinha, contorno e ligação à guia. Estes campos são opcionais no formato v2.
- `WritingDraft.anchor` guarda o toque que escolheu a vinheta ou a zona de escrita. Ao duplicar ou importar, `WritingDraft.editing` passa a apontar para a cópia do texto em correção.
- `Tool.confined` é opcional. Uma ferramenta devolve `false` quando o gesto atua sobre a folha inteira ou só sobre objetos vetoriais (Legenda, Mover, Magia em toda a folha, e Texto, que escolhe a vinheta ao pousar). Por omissão, o gesto fica na vinheta.
