# meu-bot-buffer

[![MBP 1](https://img.shields.io/badge/MBP-1-2f6feb)](https://github.com/meu-bot-modulos/meu-bot-protocol)

Módulo do [meu-bot](https://agentesgrok.com) que programa um vídeo no **Instagram**, no **X**, no **YouTube Shorts**, no **TikTok**, no **LinkedIn** e no **Substack** (como Note) de uma vez, pelo [Buffer](https://buffer.com).

## Como incluir

1. No app, abra **Módulos** e, em **Meus módulos**, cole `meu-bot-modulos/meu-bot-buffer` e clique em **Importar pelo link**.
2. Confira a prévia e clique em **Instalar**.
3. Cole a chave do Buffer (**Settings › API**, com a permissão de enviar mídia, `assets:write`), ligue o módulo e use **Testar conexão**.
4. Tem redes em outro Buffer (por exemplo, o X)? Na página do módulo, em **Contas do Buffer**, adicione a chave dele. O mesmo vídeo sai nas redes de todos com um clique só. Para tirar uma chave, peça ao agente no chat.

Pelo terminal: `npm run pagina` e abra http://127.0.0.1:8890.

## Como funciona

Escolha um vídeo da máquina, ou envie um do seu computador, reveja a legenda e a conta de cada rede, marque a hora, salve e clique em **Programar**. O arquivo vai direto para o Buffer, que publica na hora marcada.

- Nada é programado sem o clique na página. A linha de comando (`buffer/cli.mjs`), usada pelo chat, só lê e prepara.
- **Fila cheia:** o plano grátis do Buffer aceita 10 posts por conta. O que não couber fica **na fila de espera** e entra sozinho quando um post sai, o de data mais próxima primeiro. O módulo precisa estar ligado. Se a hora do post passar antes de abrir vaga, ele avisa e você escolhe outra data; o YouTube, quando as outras redes já saíram, vai para a próxima hora livre.
- Com o módulo Títulos ligado na mesma máquina, **Escrever título e descrição virais** preenche o YouTube a partir da fala do vídeo. Você escolhe entre três títulos e ajusta antes de salvar. A descrição vai sem capítulos, que não funcionam em Short, e com até três hashtags.
- Se uma rede falhar, **Tentar de novo** refaz só ela. Se a resposta do Buffer se perder, o módulo procura o post lá antes de criar outro.
- No TikTok, marque na página se o vídeo foi feito com IA ou divulga o seu próprio negócio: a rede exige esses avisos.
- As redes conectadas já vêm marcadas, com a última conta usada. Se a rede tem uma conta só, é ela que vem, mesmo que você a tenha trocado no Buffer. Com várias contas e nenhuma usada antes, escolha uma. Desmarque as redes que não quiser.
- O Buffer limita os posts por dia no YouTube (1 no plano grátis, em 24 horas corridas). Se o dia está cheio, só o YouTube vai para a próxima vaga, e a lista mostra a data; as outras redes saem na hora marcada.
- A lista mostra só o que ainda não saiu: publicado em todas as redes, o vídeo some dela sozinho.
- Cancelar ou mudar um post já programado é no Buffer.
- A chave fica em `~/.config/meu-bot/modulos/buffer.env`, as adicionais em `buffer.chaves.json`, ao lado, e o histórico em `~/.local/share/meu-bot-buffer`. `publicados.json`, ao lado do histórico, diz a outros módulos (o Foco) o que já saiu e o que está programado para sair: só a rede e a hora de cada post, sem o texto.

Testes: `npm test` (com um Buffer falso local; nada sai da máquina).
