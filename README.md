<p align="center"><img src="docs/logo.png" alt="MRdeck Idle IO" width="420"></p>

**Ranking, mercado e PvP do [pokeidle.io](https://pokeidle.io) num programa para Windows, com até quatro contas abertas.** Gratuito e de código aberto, feito por Mreis21.

No site tem o [ranking do PokeIdle](https://mreis21.github.io/mrdeck-idle-io/), as [melhores comps do Ranqueado](https://mreis21.github.io/mrdeck-idle-io/#comps) de S+ a E por elo, [quem mais farma XP](https://mreis21.github.io/mrdeck-idle-io/#farm) em cada nível, um [simulador de time](https://mreis21.github.io/mrdeck-idle-io/#time) e uma página para cada Pokémon, com [quanto vale e quais IVs importam](https://mreis21.github.io/mrdeck-idle-io/pokemon/).

## [⬇ Baixar o instalador (versão 3.11.0, 52 MB)](https://github.com/mreis21/mrdeck-idle-io/raw/instalador/MRdeck-Idle-IO-Instalador-3.11.0.exe)

## [Ver o ranking na internet, sem instalar nada](https://mreis21.github.io/mrdeck-idle-io/)

> **Projeto de fã, não oficial.** Sem ligação com o pokeidle.io, a Nintendo ou a The Pokémon Company. As marcas são dos respectivos donos.

![O ranking em cartas](docs/tela-ranking.png)

## O que ele faz

### Ranking
- Os Pokémons mais fortes do servidor em cartas, com o dono, a nota geral (acima de 100 é Lenda), os IVs que cada um usa, o valor estimado e o preço no RMT.
- Posição no geral, por tipo e por espécie, com coroa, medalhas e selo Top 5. Posição que ainda não dá para garantir aparece marcada.
- O que mais se usa no PvP, quem ganha de quem, e a página de cada treinador.

### Mercado
- De 15 em 15 minutos, as melhores compras para o seu time e para lucrar, dentro do limite de coins e gemas que você escolhe.
- Precificador: quanto vale um Pokémon, pelas vendas dos últimos 30 dias, contando espécie, evolução, nível, nota, potência, qualidade, IVs, refino e shiny. Mostra quanto cada coisa muda o preço, e avisa quando há poucas vendas parecidas.
- Lucro por dia, 7 e 30 dias, com as suas compras e vendas.

### PvP
- Lê as suas partidas e procura as melhores posições para o seu time, de 30 em 30 minutos.
- Força de 1 a 10, o que mais ajudaria a subir e o melhor Z-Move.

### Contas e rotina
- Até quatro contas lado a lado, cada uma com o próprio login, e o bônus das lives.
- O que fazer na Equipe de hunt, quem já pode evoluir e quem já pode ser vendido.

## O que ele não faz

**No jogo, ele só consulta. Quem joga é você.** O MRdeck não compra, não vende, não captura, não evolui, não entra no PvP e não mexe na Equipe. O que ele faz sozinho é entrar com o login guardado no cofre e, se você ligar, resgatar os bônus das lives nas páginas da Twitch e da Kick. Os [Termos do PokeIdle](https://pokeidle.io/terms) (seção 5) permitem extensões e programas que só consultam e proíbem qualquer um que jogue no lugar da pessoa. As consultas saem devagar, uma por vez e com limite, para não pesar no servidor.

## Instalar

1. [Baixe o instalador](https://github.com/mreis21/mrdeck-idle-io/raw/instalador/MRdeck-Idle-IO-Instalador-3.11.0.exe).
2. Abra o arquivo. A instalação é só para o seu usuário e não pede administrador.
3. O Windows pode mostrar **"O Windows protegeu seu PC"**, porque o instalador não tem assinatura digital paga. Clique em **Mais informações** e em **Executar assim mesmo**.

Precisa de Windows 10 ou 11 de 64 bits, com o [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) (o Windows 11 já vem com ele). Quem tem uma versão antiga instala por cima: contas, preços e histórico continuam.

SHA-256 do instalador: `127bac363163ccbfa80869e64839ae072e59bfbd51b032d02762aa344a635523`

## Privacidade

- Você entra na sua conta na página do próprio jogo, dentro do programa. Se quiser, o cofre guarda o login neste computador, criptografado. Nada disso sai do PC.
- Os dados ficam na pasta `%LOCALAPPDATA%\BookIdleData`. Não existe servidor do MRdeck.
- O programa fala com o jogo, com a Twitch e a Kick (se você ligar as lives) e com este repositório, para saber se há versão nova.
- Quem cuida do site liga o envio, e só nesse computador o programa lê o tracker público do Ranqueado, uma página a cada minuto e meio, para o guia de comps e o simulador.
- O site do ranking tem um contador público que só soma visitas.

## Limites

- Entram no ranking os Pokémons que o jogo mostra a todos: os P5, os shiny, os que estão à venda e os 50 do Pokémon Forte.
- Preços e chances são estimativas. Nos testes com vendas de verdade, o erro típico foi de 12% nos comuns em coins até o nível 700, 26% nos shiny e 42% nos P5 em gemas. Lucro e vitória não são garantidos.
- As regras do jogo mudam. Leia os Termos do PokeIdle.

## O site

Fica no ramo [`gh-pages`](https://github.com/mreis21/mrdeck-idle-io/tree/gh-pages), e os dados, no ramo [`dados`](https://github.com/mreis21/mrdeck-idle-io/tree/dados). As imagens dos Pokémons não estão neste repositório: o site e o programa pedem cada uma ao próprio jogo.

## Compilar

`central/` tem o motor e as telas em JavaScript, e `src/` tem a janela do Windows em C#. Precisa do Node 22, do .NET SDK 10, do NSIS e do pacote do BookIdle 1.0.21, de onde vêm o executável e as bibliotecas do WPF e do WebView2.

```sh
cd central && npm ci && node test/unidade.test.js && node montar.js && cd ..
(cd instalador && npm install)
export BK_LIBS=/caminho/do/pacote/lib/app OUT=/tmp/mrdeck
./compilar.sh 3.11.0 && (cd instalador && sh montar.sh 3.11.0)
```

## Créditos e licença

Licença [MIT](LICENSE). O MRdeck nasceu como uma versão modificada do **[BookIdle](https://github.com/PatrickKenji/BookIdle-releases)**, de Tickelicia. O simulador de PvP é o de **[briaoAle](https://github.com/briaoAle/tools)**, com ideias de Robert Cristiano e Renat3x. Os avisos completos estão em [AVISOS-DE-TERCEIROS.md](AVISOS-DE-TERCEIROS.md).

## Ajude o dev

Se o MRdeck te ajuda, me pague um energético. Qualquer valor por Pix: `mreis2122@gmail.com`

<img src="docs/pix.png" alt="QR code do Pix" width="180">
