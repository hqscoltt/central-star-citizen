# Central Star Citizen

**Star Citizen em português, com ajuda nas missões, blueprints e notícias do jogo num programa só.**

![Tela inicial da Central com o painel de novidades aberto](docs/inicio.png)

## Baixar

Pegue o `Central-Star-Citizen-Setup` na [página de versões](https://github.com/hqscoltt/central-star-citizen/releases/latest). O instalador não tem assinatura digital, então o Windows pode mostrar um aviso: clique em **Mais informações** e depois em **Executar assim mesmo**.

Depois de instalada, a Central procura versão nova ao abrir e a cada 2 horas, baixa sozinha e avisa no sininho.

## O que ela faz

- **Tradução:** instala, atualiza, desliga e remove a tradução do jogo com um clique.
- **Missões:** lê o `Game.log` e mostra a missão que você pegou, o que falta fazer, os bugs que a RSI já reconheceu e o que resolveu para a sua org.
- **Missão rastreada:** se você ligar em Ajustes, a Central segue a missão que você rastreia no jogo, usando a telemetria oficial do Star Citizen.
- **Blueprints:** mostra qual missão dá o blueprint que você procura.
- **Textos novos de patch:** quando a RSI lança texto que a tradução ainda não tem, a correção vem em uma atualização da Central.
- **Notícias:** comunidade, guias para novatos, patch notes, vídeos e situação dos servidores, atualizados sozinhos.

## Dá banimento?

A Central só coloca um arquivo de texto na pasta de tradução que o próprio jogo aceita e muda o idioma no `user.cfg`. Ela não toca na memória nem no processo do jogo, não aperta teclas e não muda nada com o jogo aberto. Nenhum programa de terceiros tem garantia total, e a regra da RSI pode mudar.

## Seus dados

A Central lê o `Game.log` e, só se você ligar, a telemetria oficial que o jogo oferece no próprio PC. Da telemetria ela usa apenas a missão rastreada, não guarda histórico e não manda comandos ao jogo. Nada disso sai do seu PC. Desligar em Ajustes apaga a senha e as linhas que a Central colocou no `user.cfg`.

Limitação: a telemetria só conta uma missão por vez, a rastreada. As outras vêm do `Game.log` da sessão atual.

Dúvidas, problemas ou privacidade: [abra um aviso no GitHub](https://github.com/hqscoltt/central-star-citizen/issues).

## Para desenvolver

```
npm install
npm start
npm test
npm run dist
```

O plugin para o Star Translator fica em `plugin-star-translator`. Para compilar, coloque os arquivos da pasta `lib` do kit de plugins do Star Translator em `plugin-star-translator/lib`.

## Créditos

A tradução é do projeto [Star Translator](https://github.com/Nxzzin/Star-Translator), de **Nxzzin** (licença MIT). Veja [LICENCAS.txt](LICENCAS.txt).

Este é um programa de fãs, grátis, independente e não oficial. Não é aprovado nem mantido pela RSI ou pelo grupo Cloud Imperium. O conteúdo que não foi feito pelos autores ou usuários pertence aos seus donos. Site oficial: [robertsspaceindustries.com](https://robertsspaceindustries.com).
