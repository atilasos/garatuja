# Garatuja

Ateliê de desenho para crianças dos 4 aos 11 anos. Ilustra textos, faz livros, apresenta trabalhos à turma e anima desenhos. O trabalho fica no dispositivo. A aplicação abre com uma folha em branco, Pintar selecionado e som desligado.

A criança é autora do desenho e do texto. Pode desfazer, retomar o trabalho e partilhá-lo como livro, apresentação ou ficheiro. A Garatuja dispensa contas, telemetria e recompensas.

- A faixa **O meu texto** mantém o texto da página à vista enquanto se desenha. **Ler** e **Imprimir** juntam cada ilustração ao texto. Desfazer recupera o texto de uma sessão de edição.
- Em **Abrir → Diapositivos**, a turma escolhe a ordem dos trabalhos e apresenta todas as páginas em ecrã inteiro. As setas e o avanço automático percorrem o texto antes de mudar de página. Em **Abrir**, usa **Usar como modelo** para desenhar por cima da primeira ilustração de outro trabalho. A borracha repõe essa ilustração.
- Os modelos de **banda desenhada** têm vinhetas a sério: o que pintas, carimbas, enches ou apagas fica dentro da vinheta onde começas. As legendas e os balões podem sair dela. Para desenhar na folha toda, abre **Organizar** e desliga **Dentro da vinheta** nessa página.
- Na **Legenda**, os balões e a caixa do Narrador têm **Largura do balão**: Estreito, Largo ou Muito largo. Um balão largo leva uma frase inteira numa ou duas linhas e nunca sai da folha.
- **Adicionar** pergunta como há de ser a página nova: **Igual a esta** (o mesmo papel e as mesmas vinhetas) ou outra cor do papel e outro modelo, para juntar uma capa lisa e páginas com números de vinhetas diferentes no mesmo trabalho.
- Em **Novo → Com espaço para escrever**, escolhe um modelo. A **Capa de livro** abre com **Texto** ativo. Toca em qualquer ponto da caixa de cima para escrever o título, que fica centrado sobre a linha. A linha de baixo é para o nome do autor. No caderno, toca na linha onde queres começar e usa Enter para passar à seguinte.
- Em **Escrever e ilustrar**, a capa e a página de livro têm a companhia de seis novos modelos. Experimenta **História em três partes**, **Cartões de palavras**, **Ficha de observação**, **Mapa de ideias**, **Carta** e **Convite**.
- Com **Texto**, toca no que escreveste para corrigir ou escolhe **Apagar texto**. Ativa **Mover texto** e arrasta as palavras. Também podes usar as setas do teclado e manter Shift premido para movimentos pequenos. **Texto livre** solta a escrita da linha ou da caixa. **Contorno das letras** dá contraste ao texto sobre o desenho.
- Em **Carimbo → Categorias**, procura pelo nome ou pelo grupo. Podes escrever «estrelicia» para encontrar **Estrelícia**. Há 28 carimbos em **Na ilha**, **Fundo do mar** e **Matemática**, além de **Pessoas de corpo inteiro** e dos restantes grupos. Usa o tamanho **Gigante** para os grandes planos.
- **Exportar → Guardar .garatuja** leva o trabalho completo, com todas as páginas, textos editáveis e rascunhos. Para continuar, usa **Abrir → Importar .garatuja**. **Guardar página em PNG** cria uma imagem da página atual, incluindo os textos pousados e as legendas.
- A gravação é automática. Se dois separadores alterarem o mesmo trabalho, a Garatuja preserva uma cópia. A exportação do professor inclui as duas versões quando ainda há um conflito por gravar. Se faltar espaço, podes mudar de página ou começar outro desenho. Usa **Guardar num ficheiro** para levar os trabalhos que ainda estão em memória.
- Em **Definições → Adulto**, mantém premido para entrar na área do professor. Podes definir ou remover o PIN, escolher as ferramentas disponíveis e exportar os trabalhos em volumes.
- Ativa **Teclado no ecrã** nas definições para escrever com rato ou toque. Podes escolher a disposição alfabética ou QWERTY. O teclado afasta-se do campo que estás a editar na folha e inclui números e sinais. Num ecrã estreito, toca em **á ç 123** para os veres e escreveres letras acentuadas. O teclado físico continua disponível.
- **Misturar cor** combina gotas de tinta e guarda as seis últimas cores escolhidas. **Encher** também permite pintar dentro de um contorno ou voltar a ver o papel de uma zona.
- A ferramenta **Texto** avisa durante a escrita se o texto exceder a folha. Se saíres da edição, o texto fica em rascunho. Ao voltar à página, podes escolher um tamanho de letra mais pequeno e pousá-lo.

As páginas criadas em versões antigas mantêm o aspeto original. As letras já pintadas fazem parte da imagem. Cria uma página a partir do modelo atualizado para usar as zonas de escrita automática.

## Correr

Usa Node.js 24.

```sh
npm ci
npm run dev
```

Para experimentar o funcionamento sem rede, corre `npm run build` e `npm run preview`. Abre a aplicação uma vez e deixa o service worker concluir a instalação.

## Testar

```sh
npx playwright install chromium
npm run check
npm run e2e
```

A matriz de layout cobre oito formatos e seis modos com cada ferramenta disponível. Verifica também Texto e Legenda com o teclado no ecrã na metade inferior da folha. A matriz de edições pendentes cobre a troca de ferramenta ou página, a duplicação, a gravação, a impressão, a leitura, a apresentação, a animação, a exportação e o recarregamento. Os testes de armazenamento abrem dois separadores na mesma origem e repetem a saída após o primeiro traço aos 0, 50, 100, 250, 350 e 500 ms.

A [especificação](docs/SPEC.md) descreve os princípios de autoria, privacidade e inclusão. O [guia de plug-ins](docs/PLUGINS.md) explica como acrescentar ferramentas e recursos. O [relatório de QA](docs/QA.md) regista os fluxos, as capturas e as medições.

## Licenças

O código da Garatuja usa a licença MIT (ver `LICENSE`).


Andika, Playwrite PT, Fredoka e Courier Prime usam a SIL Open Font License 1.1. As ilustrações Noto Emoji incluídas na biblioteca de carimbos usam Apache License 2.0. O codificador gifenc usa MIT. Os textos integrais estão em **Definições → Créditos**.
