# NEON WAVE — Cyberpunk Desktop Music Player

> **YOUR MUSIC. YOUR NIGHT. YOUR CITY.**

Aplicativo desktop de alta performance para Windows 10 e Windows 11 construído com **Rust + Tauri v2 + TypeScript**, inspirado na estética futurista HUD de Cyberpunk 2077 (identidade visual 100% original).

---

## Principais Recursos

- **Motor de Áudio Nativo em Rust (`rodio` + `symphonia-all`)**: reproduz arquivos locais **MP3, WAV, FLAC, OGG e M4A** diretamente do computador, sem copiar ou mover seus arquivos originais.
- **Visualizador de Áudio FFT Real (`rustfft`)**: captura amostras PCM em tempo real do motor Rust e renderiza 48 bandas logarítmicas em Canvas 2D (modos *Dual*, *Equalizador Neon* e *Onda Digital*).
- **Leitura de Metadados e Capas (`lofty`)**: extrai título, artista, álbum, duração, formato e capa embutida automaticamente.
- **YouTube Player Integrado**: valida links (`youtube.com/watch?v=...`, `youtu.be/...`, `shorts`, `embed`), reproduz vídeos via YouTube Embedded Player oficial diretamente dentro do WebView com moldura neon, sem abrir navegador externo e sem violar restrições da plataforma.
- **Playlists Híbridas Permanentes**: crie, renomeie, favorite, exclua e reordene playlists que combinam músicas locais e vídeos salvos do YouTube.
- **Persistência Completa em SQLite (`rusqlite`)**: biblioteca, playlists, favoritos, histórico, links do YouTube, configurações e última sessão restaurados automaticamente ao reabrir.
- **Pesquisa Global Dinâmica**: busca instantânea por músicas, artistas, álbuns, playlists e vídeos salvos do YouTube.
- **Configurações HUD**: 3 temas cyberpunk, intensidade de brilho neon, controle de glitch, animações, volume padrão, pasta da biblioteca e sensibilidade do visualizador.

---

## Arquitetura do Projeto

```text
neon-wave/
├── src-tauri/                  # Backend nativo em Rust (Tauri v2)
│   ├── src/
│   │   ├── main.rs             # Ponto de entrada Windows
│   │   ├── lib.rs              # Setup Tauri, SQLite, AudioEngine e registro de comandos
│   │   ├── commands/           # IPC commands (music, library, playlist, settings)
│   │   ├── services/           # audio.rs (rodio + FFT), metadata.rs (lofty), storage.rs
│   │   ├── models/             # Track, Playlist, YoutubeVideo, AppSettings, LastSession
│   │   └── database/           # repository.rs (SQLite WAL + CRUD + Search + Testes)
│   ├── capabilities/           # Permissões Tauri v2 (dialog, core)
│   └── tauri.conf.json         # Configuração janela, CSP YouTube e instaladores Windows (NSIS/MSI)
└── src/                        # Frontend modular em TypeScript + CSS HUD
    ├── components/             # Sidebar, Topbar, RightPanel, Toast, Modal
    ├── player/                 # PlayerController, PlayerBar, NeonVisualizer
    ├── youtube/                # Validador de URL + YouTube Player View
    ├── library/                # Biblioteca e Músicas Locais
    ├── playlists/              # Gerenciador de Playlists
    ├── pages/                  # Home, Favoritos, Histórico, Pesquisa Global, Configurações
    ├── services/               # IPC API tipada
    └── styles/                 # Tokens Cyberpunk, Layout, Componentes e Views
```

---

## Como Executar no Windows

### Pré-requisitos
- **Windows 10 / 11** (com Microsoft Edge WebView2 — já incluído no Windows 11).
- **Node.js 20+**
- **Rust (rustup + cargo)** e **Visual Studio Build Tools (C++ / MSVC)**.

### 1. Instalar dependências do frontend
```powershell
npm install
```

### 2. Executar em modo de desenvolvimento
```powershell
npm run tauri dev
```

### 3. Gerar executável e instalador Windows (`.exe` NSIS e `.msi`)
```powershell
npm run tauri build
```

Os arquivos gerados ficam em:
- Executável standalone: `src-tauri/target/release/neon-wave.exe`
- Instalador NSIS (`.exe`): `src-tauri/target/release/bundle/nsis/`
- Instalador MSI (`.msi`): `src-tauri/target/release/bundle/msi/`

### 4. Executar testes automatizados do backend Rust
```powershell
cargo test --manifest-path src-tauri/Cargo.toml
```

---

## Notas Técnicas e Limitações Conhecidas

- **YouTube Player**: Utiliza o iframe oficial do YouTube (`youtube-nocookie.com/embed`) dentro do WebView2. Vídeos cujo proprietário bloqueia incorporação externa (*embedding disabled*) exibirão a mensagem padrão do YouTube, respeitando integralmente os termos da plataforma.
- **Visualizador de Áudio no YouTube**: O visualizador FFT em tempo real processa amostras PCM do motor Rust para músicas locais; durante vídeos do YouTube, o áudio é reproduzido diretamente pelo player oficial embutido.
- **Seek em formatos específicos**: `rodio` suporta seek em MP3, WAV, FLAC, OGG e M4A; arquivos com cabeçalhos corrompidos exibem aviso amigável sem travar o app.
