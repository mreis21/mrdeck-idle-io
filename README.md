<p align="center"><img src="docs/logo.png" alt="MRdeck Idle IO" width="420"></p>

**Programa de Windows para jogar o [pokeidle.io](https://pokeidle.io) com várias contas**, com análise de mercado, compra e venda automáticas e um auxiliar de PvP. É gratuito e de código aberto.

## [⬇ Baixar o instalador (versão 2.4.0, 52 MB)](https://github.com/mreis21/mrdeck-idle-io/raw/instalador/MRdeck-Idle-IO-Instalador-2.4.0.exe)

> **Projeto não oficial.** O MRdeck não tem ligação com o pokeidle.io, o IdleHub, a Twitch, a Kick, a Nintendo ou a The Pokémon Company. As marcas são dos respectivos donos. Use por sua conta e risco e siga as regras do jogo.

O MRdeck é uma versão modificada do **[BookIdle](https://github.com/PatrickKenji/BookIdle-releases)**, de Tickelicia. O que já existia lá (contas lado a lado, Sniper, hunts, lives e votos) continua. Este projeto acrescenta as abas Mercado e PvP. Não é uma versão oficial do BookIdle.

## Instalar

1. [Baixe o instalador](https://github.com/mreis21/mrdeck-idle-io/raw/instalador/MRdeck-Idle-IO-Instalador-2.4.0.exe).
2. Abra o arquivo. A instalação é só para o seu usuário e não pede administrador.
3. O Windows pode mostrar **"O Windows protegeu seu PC"**, porque o instalador não tem assinatura digital paga. Clique em **Mais informações** e em **Executar assim mesmo**.

Precisa de Windows 10 ou 11 de 64 bits, com o [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) (o Windows 11 já vem com ele). Para atualizar, instale a versão nova por cima: contas, histórico e ajustes continuam.

## O que ele faz

### Mercado
- Compara cada oferta com as vendas de verdade e mostra as que estão abaixo do preço, com o lucro já sem a taxa.
- Compra e vende sozinho, se você ligar, dentro dos limites que você definir por compra e por dia. **Vem desligado.**
- Precificador: cole a ficha de um Pokémon e veja quanto ele vale, contando nível, IVs, qualidade e potência.
- Histórico de compras e vendas, com lucro por dia, 7 dias e mês.
- Com várias contas, cada oferta é tentada por uma conta só.

### PvP
- Simula as lutas com as regras do jogo e acha a melhor posição para o seu time.
- Ajuste automático: sai da fila, grava a posição e volta. **Vem desligado.**
- Cartas com nota de 0 a 100 para cada Pokémon.
- Melhor Z-Move para cada um, Físico ou Especial, e em quem gastar primeiro.
- Busca o time público de qualquer jogador pelo nick, com a diferença de nível e a sua melhor formação contra ele.
- Reforços à venda testados dentro do seu time, e time pronto para o Showdown e o Amador.

### Contas, Sniper, hunts e lives
- Várias contas em abas ou em grade, cada uma no próprio navegador isolado.
- Sniper com regras por item, por Pokémon, shiny, P5 ou nota.
- Ranking de hunts por XP e por ouro.
- Pontos da Twitch e da Kick, com resgate do bônus que você escolher para cada conta.

## Privacidade

- Não existe servidor do MRdeck. Tudo fica no seu PC, na pasta `%LOCALAPPDATA%\BookIdleData`. Nenhuma senha é enviada para ninguém do projeto.
- O programa fala com: `pokeidle.io` (o jogo), `idlehub.io` (voto), `twitch.tv` e `kick.com` (só se você conectar), `githubusercontent.com` (para ver se há versão nova) e `livepix.gg` (só se você clicar em apoiar o BookIdle).
- O cofre de senhas é opcional e fica criptografado no seu PC.

## Uso responsável

- As automações mexem na sua conta e gastam o seu saldo. Comece com limites baixos e acompanhe.
- Os preços e as chances são estimativas. Lucro e vitória não são garantidos.
- As regras do jogo mudam. Leia os Termos do PokeIdle antes de usar.

## Ajude o desenvolvedor

Se o MRdeck te ajuda, me pague um energético ⚡ Qualquer valor por Pix: `mreis2122@gmail.com`

<img src="docs/pix.png" alt="QR code do Pix para mreis2122@gmail.com" width="200">

## Compilar

<details>
<summary>Para quem programa</summary>

- `central/`: o motor e as telas do Mercado e do PvP (JavaScript). `npm install` e depois `node montar.js`, que gera `src/IdleDeck.App/Central`.
- `src/`: o programa de Windows (C#, WPF, WebView2). Precisa do SDK do .NET 10. `BK_LIBS` aponta para a pasta `lib/app` do pacote do BookIdle 1.0.21, de onde vêm as bibliotecas do .NET e do WebView2.
- `instalador/`: `npm install pe-library resedit`, NSIS instalado e `BK_LIBS=… OUT=… sh montar.sh <versão>`.
- Testes: `node central/test/unidade.test.js` e, com tela, `npx electron central/test/e2e-main.js`.

</details>

## Créditos e licença

Licença [MIT](LICENSE). O MRdeck existe por causa do trabalho de outras pessoas:

- **Tickelicia**: [BookIdle](https://github.com/PatrickKenji/BookIdle-releases), a base do programa.
- **briaoAle**: o motor de luta do PvP e o catálogo de espécies.
- **Robert Cristiano**: [multi-pokeidle-io](https://github.com/robertcristianoo/multi-pokeidle-io), de onde vem a integração do motor.

Os avisos completos estão em [AVISOS-DE-TERCEIROS.md](AVISOS-DE-TERCEIROS.md).
