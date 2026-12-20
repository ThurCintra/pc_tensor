# PC Sentinel

<p align="center">
  <img src="assets/icon.png" width="72" alt="" />
</p>

<p align="center">
  <a href="https://github.com/ThurCintra/pc_tensor/actions/workflows/ci.yml"><img src="https://github.com/ThurCintra/pc_tensor/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/ThurCintra/pc_tensor/releases/latest"><img src="https://img.shields.io/github/v/release/ThurCintra/pc_tensor?label=vers%C3%A3o" alt="Última versão" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/ThurCintra/pc_tensor?label=licen%C3%A7a" alt="Licença MIT" /></a>
</p>

Monitor de hardware para Windows: temperaturas, uso de CPU, memória, discos e rede em tempo real, com
alertas quando o PC esquenta e acesso pelo celular na mesma rede Wi-Fi.

Feito com Electron + React. O visual é minimalista e acompanha o tema claro ou escuro do sistema.

## Funcionalidades

- **Visão geral:** temperatura e uso de CPU e GPU, memória, latência de rede, uso por núcleo, ocupação e
  velocidade dos discos, outros sensores (placa-mãe, SSD, ventoinha) e diagnóstico de gargalo. Cada card abre a
  página com os detalhes, e *Personalizar* escolhe quais cards aparecem (a escolha fica em cada aparelho).
- **Histórico:** gráficos de temperatura e uso de 5 minutos a 24 horas (enquanto o app está aberto), com mínimo,
  média e máximo, os jogos marcados no gráfico quando ficaram em primeiro plano, exportação em CSV e o resumo da
  última sessão de carga (jogo, renderização).
- **Processos:** os programas que mais consomem, com opção de encerrar (processos do Windows são protegidos).
- **Controles:** mídia (tocar/pausar, faixas, volume), plano de energia, Modo Boost, que fecha apps em
  segundo plano para liberar memória, e os programas que abrem com o Windows, com os pesados destacados e um botão
  para desativar os recomendados (só no PC).
- **Perfis por jogo:** em *Configurações*, os jogos instalados pela Steam e pela Epic com o perfil de cada um
  (FPS competitivo, jogo gráfico pesado…), que organiza o Pit Wall quando o jogo está em foco. Um clique cria o
  perfil sugerido, um por um ou todos os que ainda não têm (só no PC).
- **Hardware:** sistema, placa-mãe, processador, placa de vídeo, memória, discos e rede; copiar resumo ou
  exportar em JSON. No PC, a seção *Diagnóstico* mostra a saúde dos discos (SMART pelo Windows) e tem testes
  rápidos de memória e da placa de vídeo.
- **Alertas:** notificação do Windows, aviso no app e vibração no celular quando CPU ou GPU passam do limite de
  temperatura; notificação também quando a memória RAM passa do limite de uso e quando um mouse, fone ou controle
  sem fio (Bluetooth ou Xbox) fica com a bateria baixa.
- **Celular:** o mesmo app abre no navegador do celular pelo QR Code, sem instalar nada (pode ser adicionado
  à tela inicial).
- **Modo compacto:** barra pequena sempre visível com CPU, GPU e RAM.
- **pc_tensor Cloud:** em *Configurações → pc_tensor Cloud*, um código de 6 dígitos vincula o PC a uma conta no
  painel web ([pc-tensor-cloud.vercel.app](https://pc-tensor-cloud.vercel.app)), que acompanha vários computadores em
  tempo real, de qualquer rede, sem abrir portas no roteador. O código do painel fica em [`cloud/`](cloud/README.md).

Sem sensor disponível, o app mostra "Sem sensor" em vez de estimar valores.

## Instalação (uso normal)

1. Baixe o `PC-Sentinel-Setup.exe` da [última release](https://github.com/ThurCintra/pc_tensor/releases/latest)
   ou gere o instalador (veja abaixo).
2. Rode o instalador. Ele cria os atalhos, libera a porta do celular no firewall e instala o driver
   [PawnIO](https://pawnio.eu), que lê a temperatura da CPU (o Windows pede permissão para isso; se o PC já tiver o
   driver, essa etapa é pulada).
3. Abra o **PC Sentinel** pelo menu Iniciar. O Windows pede permissão de administrador ao abrir: ela é
   necessária para ler as temperaturas.

Fechar a janela mantém o app na bandeja do sistema; para sair, use **Sair** no ícone da bandeja.

## Desenvolvimento

Pré-requisitos: Windows 10/11 x64 e Node.js 20 ou superior.

```bash
npm install
```

```bash
npm run dev
```

Abre o app com recarga automática ao editar a interface. Para ler temperaturas durante o desenvolvimento,
rode o terminal como administrador.

| Comando | O que faz |
|---|---|
| `npm run dev` | App em modo de desenvolvimento (Vite + Electron) |
| `npm start` | Compila a interface e abre o app (no app, **Configurações → Reiniciar como administrador** libera os sensores) |
| `npm test` | Testes unitários (Vitest) |
| `npm run lint` | Análise estática (ESLint) |
| `npm run format` | Formata o código (Prettier) |
| `npm run check` | Lint, tipos, formatação e testes (o mesmo que o CI roda) |
| `npm run build` | Compila a interface em `dist/` |
| `npm run build:bridge` | Recompila a ponte de sensores C# (`resources/sensor-bridge/pc-sensor-bridge.exe`) |
| `npm run dist` | Gera o instalador em `release/PC-Sentinel-Setup.exe` |
| `dotnet test service/PcSentinel.sln` | Compila e testa o serviço nativo (.NET 10 SDK) |

### Publicar uma release

```bash
npm version minor
git push --follow-tags
```

As versões seguem o Versionamento Semântico (`1.2.0` → `1.3.0` para novidades, `1.3.1` para correções; veja o
[guia de contribuição](CONTRIBUTING.md#versões)). Ao receber a tag, o GitHub Actions roda os testes, gera o
instalador e publica a release com o `PC-Sentinel-Setup.exe` e o `latest.yml` anexados.

## Atualizações

O app instalado procura uma versão nova nas releases do GitHub sempre que abre. Se houver, ela é baixada em segundo
plano e instalada ao reiniciar: pelo aviso "Reiniciar e atualizar", em **Configurações → Atualizações** ou na próxima
vez que o app for fechado.

## Celular

No PC, abra **Celular** e leia o QR Code com a câmera. O link leva um código de pareamento que permite ver a
telemetria e usar os controles, então compartilhe só com aparelhos seus. Para desconectar todos os
aparelhos, use **Desconectar todos os aparelhos** na mesma tela.

Se o celular não abrir a página, confira se os dois estão na mesma rede e se a porta (padrão 3890) está
liberada no firewall. O instalador e o app rodando como administrador criam a regra
`PC Sentinel LAN (3890)` sozinhos.

## Configurações

Ficam em `%APPDATA%\pc-sentinel\settings.json` e podem ser alteradas na tela **Configurações**:

- limites de temperatura de CPU e GPU (50 a 105 °C), de uso da RAM (50 a 99%), de bateria dos aparelhos sem fio
  (5 a 50%) e intervalo mínimo entre avisos;
- iniciar com o Windows (no app instalado);
- porta do servidor do celular;
- lista de apps fechados pelo Modo Boost.

O histórico térmico de longo prazo fica em `%APPDATA%\pc-sentinel\thermal_history.json`.

## Estrutura

```
src/
├── main/                     Processo principal do Electron
│   ├── index.js              Inicialização, loop de métricas e encerramento
│   ├── windows.js            Janela principal, QR Code e modo compacto
│   ├── tray.js               Ícone e menu da bandeja
│   ├── ipc.js                Canais IPC usados pela interface
│   ├── system.js             Administrador, iniciar com o Windows, notificações
│   ├── settings-store.js     Preferências e código de pareamento
│   └── telemetry/            Coletor, ponte de sensores, rede, processos, histórico e alertas
├── preload/index.js          Ponte segura entre a interface e o processo principal
├── renderer/                 Interface React (mesma para desktop e celular)
└── server/                   Servidor do celular (API, WebSocket, ações remotas)
service/                      Serviço nativo .NET 10 (nova arquitetura, ver docs/contrato-websocket.md)
cloud/                        Painel web pc_tensor Cloud (Next.js, Socket.IO e PostgreSQL), ver cloud/README.md
native/sensor-bridge/         Código C# da ponte de sensores
resources/sensor-bridge/      Ponte compilada e DLLs do LibreHardwareMonitor
scripts/                      Scripts de build
tests/                        Testes, na mesma estrutura de src/
docs/                         Arquitetura e modelo de segurança
```

Detalhes de arquitetura e do modelo de segurança em [docs/arquitetura.md](docs/arquitetura.md).

## Contribuindo

Veja o [guia de contribuição](CONTRIBUTING.md). Falhas de segurança devem ser relatadas em privado, conforme a
[política de segurança](SECURITY.md).

## Licença

[MIT](LICENSE). A ponte de sensores usa o [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor)
(MPL-2.0); veja [os avisos de terceiros](resources/sensor-bridge/THIRD_PARTY_NOTICES.md).
