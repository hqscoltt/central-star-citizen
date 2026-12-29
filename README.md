# Central Star Citizen

**Star Citizen em português, com ajuda nas missões, blueprints e notícias do jogo num programa só.**

![Tela inicial da Central com o painel de novidades aberto](docs/inicio.png)

## Baixar

Pegue o `Central-Star-Citizen-Setup` na [página de versões](https://github.com/hqscoltt/central-star-citizen/releases/latest). O instalador não tem assinatura digital, então o Windows pode mostrar um aviso: clique em **Mais informações** e depois em **Executar assim mesmo**.

Depois de instalada, a Central procura versão nova ao abrir e a cada 2 horas, baixa sozinha e avisa no sininho.

## O que ela faz

- **Tradução:** instala, atualiza, desliga e remove a tradução do jogo com um clique.
- **Missões:** lê o `Game.log` e mostra a missão que você pegou, o que falta fazer, os bugs que a RSI já reconheceu e o que resolveu para a sua org.
- **Blueprints:** mostra qual missão dá o blueprint que você procura.
- **Revisão:** deixa corrigir textos e dividir as correções com a org. A tradução com IA é opcional e usa a sua chave da API da Claude.
- **Notícias:** comunidade, guias para novatos, patch notes, vídeos e situação dos servidores, atualizados sozinhos.

## Dá banimento?

A Central só coloca um arquivo de texto na pasta de tradução que o próprio jogo aceita e muda o idioma no `user.cfg`. Ela não toca na memória nem no processo do jogo, não aperta teclas e não muda nada com o jogo aberto. Nenhum programa de terceiros tem garantia total, e a regra da RSI pode mudar.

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

Este é um programa de fãs, não oficial, sem ligação com o grupo Cloud Imperium. O conteúdo que não foi feito pelos autores ou usuários pertence aos seus donos. Site oficial: [robertsspaceindustries.com](https://robertsspaceindustries.com).
