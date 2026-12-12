# Changelog

Mudanças relevantes do PC Sentinel. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/)
e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Não lançado]

### Adicionado

- **Alerta de memória RAM:** notificação do Windows quando o uso da memória passa do limite (90% por padrão,
  ajustável entre 50% e 99% em *Configurações → Alertas*), com a mesma regra dos alertas de temperatura: avisa uma
  vez, rearma 5 pontos abaixo do limite e respeita o intervalo entre avisos.
- **Alerta de bateria baixa** de mouse, teclado, fone e controle sem fio: aparelhos Bluetooth avisam no limite
  configurado (20% por padrão, entre 5% e 50%) e controles de Xbox no nível "baixo" do XInput. Avisa uma vez por
  aparelho e volta a avisar depois de carregar. A consulta roda a cada 5 minutos, em segundo plano. Mouses com
  receptor USB próprio (Logitech, Razer…) não informam a bateria ao Windows e ficam de fora.
- **Inicialização com o Windows** em *Controles*: os mesmos programas da aba Inicializar do Gerenciador de Tarefas,
  com interruptor para ativar ou desativar cada um. Launchers de jogos, chat, música e outros apps conhecidos por
  pesar ao ligar o PC aparecem com "Impacto alto" (uma lista do PC Sentinel, não uma medição), e o botão *Desativar
  recomendados* desliga os que estão ativos de uma vez, depois de confirmar. Desativar não desinstala nada e vale
  também no Gerenciador de Tarefas; drivers, antivírus e antitrapaça nunca são recomendados. Só no app do PC.
- **Perfis por jogo** em *Configurações*: o serviço encontra os jogos instalados pela Steam (todas as bibliotecas) e
  pela Epic e mostra o perfil que cada um recebe hoje: o seu, o das listas do PC Sentinel ou o automático pela GPU.
  Um clique cria o perfil com a sugestão (ou outro escolhido na lista), e *Criar perfis para N jogos sem perfil* faz
  isso de uma vez. Dá para voltar um jogo ao automático e remover perfis de outros executáveis. Antes, as regras de
  perfil só existiam no contrato do serviço, sem tela. Novo comando `DETECT_GAMES`, aceito só do próprio PC.
- **Histórico** com períodos de 1, 6 e 24 horas, além de 5 e 15 minutos. Até 1 hora o gráfico usa todas as leituras;
  acima disso, médias de 30 segundos, e o resumo continua mostrando o mínimo e o máximo reais. As leituras ficam
  guardadas enquanto o app está aberto, até 24 horas.
- **Jogos marcados no gráfico:** quando um jogo fica em primeiro plano (perfil FPS competitivo ou jogo pesado), o
  Histórico pinta o período com o nome do jogo e uma linha no início, e o card *Jogos no intervalo* lista quando cada
  um começou e terminou.
- **Exportar CSV** no Histórico: as leituras do intervalo na tela, com o jogo em primeiro plano em cada uma, no
  formato que o Excel em português abre direto (";" entre colunas e vírgula decimal).
- **Diagnóstico** em *Hardware* (só no app do PC):
  - *Saúde dos discos*: estado de cada disco pelo Windows (SMART) e, com o app aberto como administrador, desgaste
    do SSD, temperatura, horas ligado e erros sem correção, com aviso quando algo preocupa.
  - *Teste de memória*: grava e confere padrões em parte da memória livre (3 passadas, alguns segundos) e mede a
    velocidade de escrita. Um botão abre o Diagnóstico de Memória do Windows, que testa a memória inteira ao
    reiniciar.
  - *Teste da placa de vídeo*: 1 minuto de carga pesada em WebGL, acompanhando temperatura e uso. O resultado diz se
    o desempenho caiu (limitação por temperatura ou energia), se a GPU passou do limite de alerta ou se o driver
    reiniciou.
- **Visão geral personalizável:** cada card abre a página com os detalhes (Processador e Placa de vídeo no Histórico;
  Memória, Núcleos, Diagnóstico e Processos em Processos; Rede, Armazenamento e Outros sensores em Hardware), pelo
  clique no card ou pelo título, que também funciona pelo teclado. O botão *Personalizar* escolhe quais cards
  aparecem; a escolha fica salva em cada aparelho, então PC e celular podem mostrar coisas diferentes.

### Alterado

- *Configurações → pc_tensor Cloud* já vem com o endereço do site oficial
  ([pc-tensor-cloud.vercel.app](https://pc-tensor-cloud.vercel.app)): para vincular o PC, basta o código de 6
  dígitos. Quem hospeda a própria nuvem continua podendo trocar o endereço.

## [1.5.0] - 2026-11-23

### Adicionado

- **Visual novo, minimalista:** cinzas neutros nos temas claro e escuro, bordas finas, sem sombras nem
  gradientes, fonte Geist, ícones Phosphor em traço fino e um ícone novo do app (hexágono com pulso). Cor só
  onde significa algo: âmbar para atenção, vermelho para crítico e verde para tudo certo.
  - Os cards de cima da Visão geral deixam os medidores na mesma altura, e a barra da memória mostra o uso
    (a paginação foi para o texto).
  - Configurações com a mesma largura das outras telas e as opções de cada seção num bloco só.
  - Pit Wall com o mesmo visual do resto do app (status, cards, interruptor de vibração).
  - Confirmações de encerrar processo e desconectar aparelhos com o botão em vermelho.
- **Ícones dos programas em Processos**, extraídos do próprio executável como no Gerenciador de Tarefas. O
  caminho do executável fica no PC e não vai para o celular, que mostra um ícone genérico.

## [1.4.7] - 2026-11-20

### Corrigido

- **Uso de memória menor (de ~629 MB para ~390 MB no total):**
  - O serviço nativo não é mais compactado dentro do executável: o .NET descompactava todas as bibliotecas na
    memória ao abrir. Agora elas são lidas direto do disco (de ~219 MB para ~132 MB). O executável do serviço fica
    maior no disco, mas o instalador continua do mesmo tamanho.
  - O serviço passa a medir leitura, gravação e atividade do disco, e a ponte de sensores antiga fica desligada
    enquanto ele está no ar (~38 MB a menos). Sem administrador ou sem o serviço, a ponte volta como antes.
  - A janela não usa mais a aceleração gráfica e o JavaScript é otimizado para memória (~100 MB a menos), com o
    mesmo uso de processador. O corretor ortográfico, que não era usado, foi desligado.

## [1.4.6] - 2026-11-15

### Corrigido

- **Início com o Windows sumia ao atualizar:** o instalador novo roda o desinstalador da versão anterior, e ele
  apagava a tarefa que abre o app como administrador no boot. Agora o desinstalador só remove a tarefa numa
  desinstalação de verdade, e o app recria a tarefa que sumiu sem o usuário ter desligado a opção (o que também
  restaura quem atualizou da 1.4.4 ou da 1.4.5).

## [1.4.5] - 2026-11-14

### Corrigido

- **Relatório de sessão de carga alta não começava:** exigia 3 minutos seguidos acima de 65% de uso, e uma única
  leitura abaixo disso zerava a contagem; como a carga de um jogo oscila, a sessão quase nunca começava. Agora ela
  começa com cerca de 1 minuto acima de 60% (processador ou placa de vídeo), quedas de até 15 s não zeram a contagem
  e o relatório conta desde o início da carga alta. O *Histórico* mostra quando a carga alta foi detectada e a sessão
  em andamento, e sem sensor de temperatura o relatório mostra "—" em vez de 0 °C.

## [1.4.4] - 2026-11-10

### Corrigido

- **Início com o Windows sem o UAC:** o app abria no boot sem administrador e se reabria pedindo o UAC toda vez que
  o PC ligava. Agora ele é aberto por uma tarefa do Agendador de Tarefas que já roda como administrador, sem
  perguntar nada (sem parar na bateria nem limite de tempo). Quem já tinha o início com o Windows ligado é migrado
  sozinho na próxima vez que o app abrir como administrador. Sem administrador, segue a entrada comum, que pede o
  UAC como antes; desligar a opção ou desinstalar o app remove a tarefa.

## [1.4.3] - 2026-10-28

### Adicionado

- **Driver PawnIO no instalador:** o LibreHardwareMonitor lê temperatura, clock e potência da CPU por esse driver, e
  sem ele esses valores ficavam vazios (só carga e discos funcionavam). O instalador agora instala o PawnIO 2.2.0
  oficial quando o PC ainda não tem, conferido pelo hash. Se o UAC for recusado, a *Visão geral* avisa que falta o
  driver e tem o botão *Baixar o PawnIO*; o aviso some sozinho depois da instalação.
- Nova logo: escudo com linha de pulso. O ícone do Windows tem de 16 a 256 px (nítido na barra de tarefas e na
  bandeja) e os ícones do celular têm os tamanhos declarados no manifest.

### Corrigido

- **Temperatura da CPU parada num valor fixo:** sem leitura real, o app usava a zona térmica ACPI do Windows, que em
  muitos notebooks é um valor fixo da placa-mãe e não do processador. Agora a CPU mostra "Sem sensor" com o motivo,
  em vez de um número que não muda.

## [1.4.2] - 2026-10-26

### Corrigido

- **Pit Wall perdia os dados ao reiniciar o app:**
  - Fechar o app matava o serviço nativo antes da gravação (feita a cada minuto), perdendo até 1 minuto de energia,
    linhas de base de temperatura e eficiência. Agora o app pede o encerramento e o serviço grava tudo antes de sair
    (encerrado à força só se não sair em 5 s).
  - *Eficiência do silício* guarda o acumulado no banco e não volta para "—" a cada reinício.
  - *Saúde térmica* é avaliada logo ao abrir, sem esperar o primeiro minuto.
  - O *Taxímetro de energia* mostra o custo de **hoje**, que não zera ao reiniciar (antes mostrava só a sessão).
  - Tudo usa a gravação que já existia (1 vez por minuto e ao fechar): nenhuma escrita extra em disco durante o uso.

## [1.4.1] - 2026-10-26

### Corrigido

- **App abria e fechava em 1 segundo:** o instalador marcava o executável como "exige administrador", e com isso o
  Windows recusava criar os processos de vídeo e de página do Chromium, que fechava o app ("GPU process isn't
  usable"). Reinstalar não resolvia. Agora o executável abre normalmente e pede o administrador (UAC) logo ao abrir;
  recusando, o app abre sem as temperaturas e oferece tentar de novo.
- Se algo falhar ao iniciar, aparece uma mensagem com o erro e um registro em
  `%APPDATA%\pc-sentinel\startup-error.log`, em vez de um processo invisível que impedia abrir o app de novo.

## [1.4.0] - 2026-10-25

### Adicionado

- **Pit Wall como HUD de mesa:** *Tela sempre ativa* (Screen Wake Lock: o celular não apaga a tela enquanto o PC está
  ao vivo e volta a segurar quando a aba reaparece) e *Proteção OLED* (fundo preto absoluto e deslocamento de 1 px por
  minuto contra burn-in). As duas preferências ficam salvas em cada aparelho.
- **Regras de perfil do usuário:** comandos `SET_PROFILE_RULE`, `REMOVE_PROFILE_RULE` e `GET_PROFILE_RULES` no
  contrato v2 para classificar qualquer jogo ou programa (ex.: `meu_jogo.exe` como FPS competitivo). A regra vence as
  listas fixas e fica salva no SQLite do serviço.
- **Modo eco:** com a janela minimizada ou escondida, as métricas não são enviadas ao renderer; coleta, alertas,
  celular e serviço nativo seguem iguais, e a leitura mais recente aparece na hora ao restaurar.

### Corrigido

- Sensores sem disputa entre o serviço nativo e a ponte legada: com o serviço no ar, o app usa as leituras dele e a
  ponte roda só com os contadores de I/O de disco (`--no-hardware`), sem abrir o LibreHardwareMonitor; sem o
  serviço, a ponte volta sozinha ao modo completo.
- Juiz de Lag sem perda de pacote falsa: cada alvo de ping recebe no máximo um pacote por segundo (antes um gateway
  lento podia colar dois pings seguidos ao 1.1.1.1, que os descartava), e a latência do fallback TCP é medida com
  relógio de alta resolução.
- O servidor do celular nunca usa a porta 3891 (do serviço nativo) como alternativa quando a 3890 está ocupada.
- A publicação do serviço falha se alguma biblioteca nativa ficar fora do executável único, e a release não procura
  mais certificado de assinatura no runner.

## [1.3.1] - 2026-10-25

### Corrigido

- Os botões de mídia (*Controles*, no PC e no celular) não funcionavam: o app usava `SendKeys([char]179)`, que
  digita um caractere em vez de apertar a tecla de mídia, e abria um PowerShell novo a cada clique. Agora eles
  apertam as teclas de mídia e volume do Windows de verdade (como as do teclado), funcionando com Spotify, YouTube
  e o volume do sistema, e respondem na hora.

## [1.3.0] - 2026-10-24

### Adicionado

- **pc_tensor Cloud** (`cloud/`, Etapas 1 e 2): base do painel web multiusuário.
  - Banco PostgreSQL com Prisma 7 (usuários, contas OAuth, computadores, códigos de pareamento, histórico e
    alertas) e migração inicial.
  - Site Next.js 16 com Auth.js: cadastro e login por e-mail e senha (Argon2id), Google e GitHub com conferência
    de e-mail verificado, recuperação de senha por link de uso único e limite de tentativas.
  - API de computadores e pareamento por código de 6 dígitos (5 minutos, uso único, `DeviceToken` guardado só
    como hash).
  - Servidor de tempo real Socket.IO com autenticação separada para PCs e navegadores, salas por computador,
    presença (`HEARTBEAT` de 60 s sem espectadores, `LIVE` de 250 ms com o painel aberto), comandos só da lista
    permitida e detecção de travamento sob carga.
  - 30 testes com PostgreSQL em memória (PGlite) e job próprio no CI.
- **Agente da nuvem** (Etapa 3) no serviço nativo: pareamento pelo app (*Configurações → pc_tensor Cloud*) ou por
  `--pair`, token cifrado com DPAPI, conexão reversa com reconexão exponencial, modos HEARTBEAT/LIVE com fila
  offline, alertas de superaquecimento pelos limites do site e comandos só da lista permitida. Teste de ponta a
  ponta com o serviço real (`npm run e2e:agent` em `cloud/`).
- O servidor de tempo real derruba em até 1 minuto a conexão de um PC removido no site.
- **Site da nuvem** (Etapa 4): telas de entrar, cadastrar e recuperar senha; "Meus Computadores" com o status de
  cada PC ao vivo (online, em jogo, alerta térmico, offline) e as temperaturas; modal de pareamento com o código
  de 6 dígitos e confirmação automática; ajustes por PC (nome, limites de alerta, remoção) e página da conta com
  a tarifa de energia. Os limites alterados no site chegam ao PC em até 1 minuto.
- `npm run db:dev` em `cloud/`: PostgreSQL local para desenvolver sem criar banco na nuvem (dados em
  `~/.pc-tensor-cloud/pglite`, fora do projeto).
- **Painel ao vivo de cada PC no site** (Etapa 5): Bento Grid camaleão com os cards do Pit Wall, Raio-X térmico em
  SVG, taxímetro em reais com o mês somado na nuvem e projeção, caixa preta dos últimos 60 s com Post-Mortem
  automático quando o servidor confirma um travamento, vibração no celular e Stutter Buster remoto.
- **Atualizações nas Configurações**: seção no topo com a versão instalada, o estado da busca (com o progresso do
  download), quando foi a última verificação, os botões *Verificar agora* e *Reiniciar e atualizar*, o link para
  as novidades da versão no GitHub e a opção de procurar atualizações ao abrir o app.

## [1.2.1] - 2026-10-24

### Corrigido

- O Pit Wall trocava de layout várias vezes por segundo (o Raio-X mudava de tamanho sozinho). Um app fora da
  lista de jogos virava "jogo pesado" com a GPU acima de 70% e voltava logo abaixo disso, e o próprio PC Sentinel
  em foco entrava nessa regra. Agora o app em si nunca conta como jogo, a GPU tem folga (entra em 70%, sai abaixo
  de 40%) e o perfil só muda depois de 3 segundos seguidos.
- Em desenvolvimento, o app abria o serviço publicado em `build/service` mesmo quando o compilado depois era mais
  novo; agora usa sempre o mais recente.

## [1.2.0] - 2026-10-24

### Adicionado

- **Pit Wall**: nova página (no PC e no celular) que muda de layout conforme o que está aberto no PC — FPS
  competitivo, jogo gráfico pesado, trabalho ou uso leve.
  - Temperatura de CPU e GPU com tendência e contagem regressiva até o limite (throttling).
  - Juiz de Lag: diz se o travamento no jogo é culpa da rede, de um gargalo de CPU ou da memória de vídeo cheia.
  - Raio-X: o gabinete desenhado com cada peça colorida pela temperatura real e as ventoinhas na rotação lida.
  - Taxímetro de energia: quanto a sessão e o mês estão custando em reais, com a tarifa da sua conta.
  - Stutter Buster: um botão que libera o cache de memória do Windows e baixa a prioridade de navegadores e
    launchers por 5 minutos (exige o app aberto como administrador).
  - Saúde térmica: avisa quando o PC esquenta mais que há semanas com o mesmo consumo (poeira ou pasta térmica).
  - Eficiência do silício: MHz por watt e estabilidade da tensão sob carga.
- **Caixa preta**: o celular guarda os últimos 60 segundos de telemetria. Se o PC travar ou der tela azul, abre o
  **Post-Mortem** com a linha do tempo até o milissegundo da queda e os picos de temperatura, potência e VRAM.
- Vibração no celular durante jogos: 2 toques curtos para problema de rede, 3 médios para "vai esquentar" e longa
  para temperatura crítica.
- **Atualização automática**: o app procura versões novas sempre que abre, baixa em segundo plano e instala ao
  reiniciar (aviso "Reiniciar e atualizar" ou Configurações → Atualizações). Vale a partir desta versão.
- Serviço de telemetria nativo (.NET 10), iniciado junto com o app, com histórico em SQLite. O instalador libera
  a porta 3891 no firewall para o celular.

### Alterado

- Versões no padrão de projetos grandes (Versionamento Semântico) a partir da 1.0.0: as antigas 0.1.0 e 0.2.0 são
  a 1.0.0 e a 1.1.0.
- Electron, React 19 e demais dependências atualizados.

### Corrigido

- Com a porta 3890 ocupada por outro programa, o app mostrava "A JavaScript error occurred in the main process" e
  não abria; agora usa a porta seguinte.
- A página Hardware não faz mais uma renderização extra ao abrir.

### Para desenvolvedores

- TypeScript (`npm run typecheck`), Tailwind 4 nas telas novas e configurações do Vite em `.mjs`.
- Contrato do WebSocket v2 em `docs/contrato-websocket.md`; serviço em `service/` com 40 testes xUnit.
- `PC_SENTINEL_DATA_DIR` roda uma cópia de desenvolvimento ao lado do app instalado.

## [1.1.0] - 2026-10-24

### Alterado

- Estrutura do projeto reorganizada: `src/main` dividido em janelas, bandeja, IPC e sistema; telemetria em
  `src/main/telemetry` (ponte de sensores, LibreHardwareMonitor, métricas nativas e inventário de hardware).
- O snapshot simulado saiu do código do app; os testes usam fontes simuladas injetadas no coletor.
- Ponte de sensores: código C# em `native/sensor-bridge/` e executável com as DLLs em `resources/sensor-bridge/`,
  sem os arquivos da interface gráfica do LibreHardwareMonitor (~5 MB a menos no instalador).
- Electron 34 (sem suporte) atualizado para o 44, corrigindo as falhas de segurança conhecidas; Vitest 3 → 4.
  `npm audit` sem vulnerabilidades.
- React e React DOM passam a ser só dependências de build (já vão embutidos na interface compilada).
- A versão exibida na página Hardware vem do `package.json`.

### Adicionado

- ESLint, Prettier e EditorConfig, com `npm run lint`, `npm run format` e `npm run check`.
- Licença MIT, avisos de licença de terceiros, guia de contribuição, política de segurança e modelos de
  issue e pull request.
- Dependabot para dependências npm e GitHub Actions.

### Corrigido

- A página Hardware dizia que havia temperatura de GPU mesmo sem nenhum sensor.
- Os testes gravavam `thermal_history.json` na raiz do projeto.

## [1.0.0] - 2026-10-23

Primeira versão publicada.

- Telemetria em tempo real de CPU, GPU, memória, discos, rede e processos, com temperaturas reais pela ponte
  de sensores (LibreHardwareMonitorLib).
- Histórico térmico, relatório de sessões de carga e alertas de temperatura com notificação do Windows.
- Acesso pelo celular na rede local (PWA) com pareamento por QR Code e token revogável.
- Controles remotos: encerrar processo, plano de energia, Modo Boost e mídia.
- Instalador para Windows com início automático e liberação da porta no firewall.

[Não lançado]: https://github.com/ThurCintra/pc_tensor/compare/v1.5.0...HEAD
[1.5.0]: https://github.com/ThurCintra/pc_tensor/compare/v1.4.7...v1.5.0
[1.4.7]: https://github.com/ThurCintra/pc_tensor/compare/v1.4.6...v1.4.7
[1.4.6]: https://github.com/ThurCintra/pc_tensor/compare/v1.4.5...v1.4.6
[1.4.5]: https://github.com/ThurCintra/pc_tensor/compare/v1.4.4...v1.4.5
[1.4.4]: https://github.com/ThurCintra/pc_tensor/compare/v1.4.3...v1.4.4
[1.4.3]: https://github.com/ThurCintra/pc_tensor/compare/v1.4.2...v1.4.3
[1.4.2]: https://github.com/ThurCintra/pc_tensor/compare/v1.4.1...v1.4.2
[1.4.1]: https://github.com/ThurCintra/pc_tensor/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/ThurCintra/pc_tensor/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/ThurCintra/pc_tensor/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/ThurCintra/pc_tensor/compare/v1.2.1...v1.3.0
[1.2.1]: https://github.com/ThurCintra/pc_tensor/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/ThurCintra/pc_tensor/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/ThurCintra/pc_tensor/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/ThurCintra/pc_tensor/releases/tag/v1.0.0
