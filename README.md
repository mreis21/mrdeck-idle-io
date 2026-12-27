<p align="center"><img src="docs/logo.png" alt="MRdeck Idle IO" width="420"></p>

**Conselheiro de mercado e de PvP para o [pokeidle.io](https://pokeidle.io), em Windows.** Você traz os dados do jogo, ele faz as contas e diz o que configurar. É gratuito e de código aberto.

## [⬇ Baixar o instalador (versão 3.0.0, 52 MB)](https://github.com/mreis21/mrdeck-idle-io/raw/instalador/MRdeck-Idle-IO-Instalador-3.0.0.exe)

> **Projeto não oficial.** O MRdeck não tem ligação com o pokeidle.io, a Nintendo ou a The Pokémon Company. As marcas são dos respectivos donos.

![O que comprar](docs/tela-radar.png)

## Por que a versão 3 é diferente

Desde 27/12/2026 os [Termos do PokeIdle](https://pokeidle.io/terms) proíbem qualquer programa de fora que jogue, clique, negocie ou mande comandos no lugar da pessoa. Por isso o Sniper, a compra e a venda sozinhas, o ajuste do PvP e todas as outras automações **saíram do MRdeck**. Se você usa a 2.4.0 ou mais antiga, desligue e atualize.

A versão 3 não abre o jogo, não lê a tela dele e não manda nada para ele. As únicas automações que ela cita são as do próprio jogo, que você liga lá.

## Como usar

1. **Preços, uma vez por dia.** No jogo: RMT → Tabela de preços → aba Pokemon → **Exportar planilha** (uma por hora). Arraste o arquivo para a janela do MRdeck.
2. **Seus Pokémon.** Abra a ficha dele no jogo, clique em **Copiar p/ ChatGPT** e aperte Ctrl+V no MRdeck.
3. **Leve a resposta para o jogo.** A tela Automações diz o que pôr em cada uma.

## O que ele faz

### Mercado
- **O que comprar:** buscas prontas para o Radar do RMT, com nível, nota e preço máximo, testadas nas vendas que já aconteceram.
- **Por quanto vender:** preço dos itens e dos seus Pokémon em coins e em gemas, e qual moeda rende mais.
- **Precificador:** quanto vale um Pokémon, contando nível, nota, potência, IVs e refino.
- **Lucro:** as suas compras e vendas entram pela planilha, com o lucro por dia, 7 e 30 dias.

### PvP
- Simula as lutas com as regras de 27/12/2026 e acha a melhor posição para o time.
- Até cinco formações para o Rodízio do jogo, e se vale a pena rodar.
- Força de 1 a 10, o que mais ajudaria a subir, melhor Z-Move e que tipo de Pokémon falta.
- Adversários: cole o time de alguém e veja a sua melhor formação contra ele.
- Testar um anúncio antes de comprar, comparar dois Pokémon e montar time para o Showdown e o Amador.

### Pokémon e rotina
- Cartas com nota de 0 a 100, o caminho da evolução com nível e pedra, e quanto cada um passa a valer subindo.
- Lista do que renova todo dia e toda semana, para até quatro contas.

## Instalar

1. [Baixe o instalador](https://github.com/mreis21/mrdeck-idle-io/raw/instalador/MRdeck-Idle-IO-Instalador-3.0.0.exe).
2. Abra o arquivo. A instalação é só para o seu usuário e não pede administrador.
3. O Windows pode mostrar **"O Windows protegeu seu PC"**, porque o instalador não tem assinatura digital paga. Clique em **Mais informações** e em **Executar assim mesmo**.

Precisa de Windows 10 ou 11 de 64 bits, com o [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) (o Windows 11 já vem com ele). Quem tem a versão antiga instala por cima: preços, partidas e histórico continuam.

SHA-256 do instalador: `858f9f279f178aaedec57e1e4ec0e2e6cae64fe9338f939f89e39af1ac4c14f3`

## Privacidade

- Tudo fica no seu PC, na pasta `%LOCALAPPDATA%\BookIdleData\Central`. Não existe servidor do MRdeck, e ele não pede login nem senha de nada.
- A única conexão que o programa faz é ler o arquivo [`versao.json`](versao.json) deste repositório, para avisar quando há versão nova. O botão de abrir o jogo só abre o seu navegador.

## Limites

- Preços e chances são estimativas, feitas com o que já foi vendido e com lutas simuladas. Lucro e vitória não são garantidos.
- As regras do jogo mudam. Leia os Termos do PokeIdle.

## Compilar

`central/` tem o motor e as telas em JavaScript, e `src/` tem a janela do Windows em C#. Precisa do Node 22, do .NET SDK 10, do NSIS e do pacote do BookIdle 1.0.21, de onde vêm o executável e as bibliotecas do WPF e do WebView2.

```sh
cd central && npm ci && node test/unidade.test.js && node montar.js && cd ..
(cd instalador && npm install)
export BK_LIBS=/caminho/do/pacote/lib/app OUT=/tmp/mrdeck
./compilar.sh 3.0.0 && sh instalador/montar.sh 3.0.0
```

## Créditos e licença

Licença [MIT](LICENSE). O MRdeck nasceu como uma versão modificada do **[BookIdle](https://github.com/PatrickKenji/BookIdle-releases)**, de Tickelicia. O simulador de PvP é o de **[briaoAle](https://github.com/briaoAle/tools)**, com ideias de Robert Cristiano e Renat3x. Os avisos completos estão em [AVISOS-DE-TERCEIROS.md](AVISOS-DE-TERCEIROS.md).

## Ajude o desenvolvedor

Se o MRdeck te ajuda, me pague um energético ⚡ Qualquer valor por Pix: `mreis2122@gmail.com`

<img src="docs/pix.png" alt="QR code do Pix" width="180">
