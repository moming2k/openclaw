# OpenClaw Architecture Analysis: LLM Providers & Messaging Channels

## 1. LLM Provider Architecture

OpenClaw uses a **provider-agnostic abstraction** where every LLM provider maps to one of these standardized wire protocols:

| API Type | Providers |
|----------|-----------|
| `openai-completions` | OpenAI, Groq, Ollama, Moonshot, Venice, Qwen |
| `anthropic-messages` | Anthropic, MiniMax, Xiaomi, Synthetic |
| `google-generative-ai` | Google Gemini |
| `bedrock-converse-stream` | AWS Bedrock (Claude, Llama, Mistral via AWS) |
| `github-copilot` | GitHub Copilot |

### Provider Configuration

Each provider is defined as a `ModelProviderConfig`:

```typescript
type ModelProviderConfig = {
  baseUrl: string;                      // Provider API endpoint
  apiKey?: string;                      // API key
  auth?: ModelProviderAuthMode;         // "api-key" | "aws-sdk" | "oauth" | "token"
  api?: ModelApi;                       // Which wire protocol
  headers?: Record<string, string>;     // Custom headers
  models: ModelDefinitionConfig[];      // Available models
};
```

### Credential Resolution Order

1. Profile-specific auth profiles
2. Environment variables (e.g., `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`)
3. Auth profiles from store (API key, OAuth, bearer token)
4. AWS SDK credentials (for Bedrock)
5. Explicit `apiKey` in config file

### Key Files

- `src/agents/models-config.providers.ts` — Provider definitions and implicit discovery
- `src/config/types.models.ts` — `ModelProviderConfig` and `ModelApi` types
- `src/agents/model-selection.ts` — Model routing (`provider/model-id` format)
- `src/agents/model-auth.ts` — Credential resolution chain
- `src/agents/auth-profiles/` — Credential storage

---

## 2. WhatsApp Integration

WhatsApp uses **Baileys** (`@whiskeysockets/baileys`), a reverse-engineered WhatsApp Web protocol client.

### Flow

1. **Auth**: QR code scan links to WhatsApp account. Multi-file auth state stored locally.
2. **Inbound**: Baileys socket listens for `messages.upsert` events → extracts text/media/mentions from protobuf → normalizes to common message format.
3. **Outbound**: Calls `sock.sendMessage(jid, message)` via Baileys socket.

### Key Files

- `extensions/whatsapp/src/channel.ts` — Channel plugin definition
- `src/web/session.ts` — Baileys socket creation & management
- `src/web/inbound/monitor.ts` — Message listener
- `src/web/inbound/extract.ts` — Protobuf → normalized message
- `src/web/outbound.ts` — `sendMessageWhatsApp()`
- `src/web/auth-store.ts` — Credential backup/restore

---

## 3. Channel Plugin Architecture

Every messaging channel implements a `ChannelPlugin` with composable adapters:

```
ChannelPlugin
  ├── ChannelConfigAdapter      — Account enumeration & config
  ├── ChannelOutboundAdapter    — sendText(), sendPayload()
  ├── ChannelGatewayAdapter     — Start/stop listener
  ├── ChannelAuthAdapter        — Login flows (QR, token, OAuth)
  ├── ChannelSecurityAdapter    — DM allowlists, access control
  ├── ChannelGroupAdapter       — Group-specific rules
  ├── ChannelStatusAdapter      — Health checks
  ├── ChannelThreadingAdapter   — Reply/thread handling
  └── ChannelMessageActionAdapter — Reactions, edits, deletes
```

### Message Flow

```
Inbound:  Platform SDK → Monitor → Extract/Normalize → Route → Agent
Outbound: Agent reply → Chunk/split → Delivery router → Channel send
```

### Plugin Directory Structure

```
extensions/{channel}/
├── index.ts                 # Plugin registration
├── package.json             # Channel-specific deps
├── openclaw.plugin.json     # Manifest
└── src/channel.ts           # ChannelPlugin implementation
```

---

## 4. Library Reference

### Messaging Platform SDKs

| Library | Package | Function |
|---------|---------|----------|
| Baileys | `@whiskeysockets/baileys` | WhatsApp Web protocol. QR auth, send/receive, media, groups |
| Grammy | `grammy` | Telegram Bot API. Polling/webhooks, rate limiting |
| Slack Bolt | `@slack/bolt` + `@slack/web-api` | Slack bot framework. Socket Mode, events |
| Discord | `discord-api-types` | Discord REST + Gateway WebSocket types |
| Matrix SDK | `@vector-im/matrix-bot-sdk` | Matrix protocol with E2EE |
| MS Teams | `@microsoft/agents-hosting` | Microsoft Teams bot |
| LINE SDK | `@line/bot-sdk` | LINE Messaging API |
| Lark/Feishu | `@larksuiteoapi/node-sdk` | Feishu/Lark API |
| Twitch | `@twurple/api` + `@twurple/chat` | Twitch chat IRC + API |
| Nostr | `nostr-tools` | Nostr decentralized protocol |
| Urbit | `@urbit/http-api` | Urbit network messaging |
| Google Chat | `google-auth-library` | Google Chat REST API auth |

### LLM / AI Libraries

| Library | Package | Function |
|---------|---------|----------|
| Pi AI | `@mariozechner/pi-ai` | Core LLM abstraction: model registry, streaming, auth |
| Pi Agent Core | `@mariozechner/pi-agent-core` | Agent reasoning loop, tool use, context |
| AWS Bedrock | `@aws-sdk/client-bedrock` | AWS Bedrock multi-model API |
| OpenAI | `openai` | OpenAI API client (embeddings) |
| LanceDB | `@lancedb/lancedb` | Vector DB for semantic memory |
| sqlite-vec | `sqlite-vec` | SQLite vector extension |

### Web Server / HTTP

| Library | Package | Function |
|---------|---------|----------|
| Express | `express` | HTTP server for webhooks |
| Hono | `hono` | Lightweight HTTP framework |
| ws | `ws` | WebSocket server/client |
| Undici | `undici` | Fast HTTP client |

### Media Processing

| Library | Package | Function |
|---------|---------|----------|
| Sharp | `sharp` | Image processing |
| PDF.js | `pdfjs-dist` | PDF parsing |
| Playwright | `playwright-core` | Browser automation, screenshots |
| Edge TTS | `node-edge-tts` | Text-to-speech |
| file-type | `file-type` | MIME type detection |

### Data / Validation

| Library | Package | Function |
|---------|---------|----------|
| Zod | `zod` | Schema validation + TypeScript types |
| TypeBox | `@sinclair/typebox` | JSON Schema generation |
| AJV | `ajv` | JSON Schema validator |
| YAML | `yaml` | YAML parsing |
| JSON5 | `json5` | Relaxed JSON parsing |

### CLI / Terminal

| Library | Package | Function |
|---------|---------|----------|
| Commander | `commander` | CLI argument parsing |
| Clack | `@clack/prompts` | Interactive prompts |
| Chalk | `chalk` | Terminal colors |
| qrcode-terminal | `qrcode-terminal` | QR codes in terminal |

### Utilities

| Library | Package | Function |
|---------|---------|----------|
| dotenv | `dotenv` | Load .env files |
| chokidar | `chokidar` | File watcher |
| croner | `croner` | Cron scheduling |
| jiti | `jiti` | Runtime TS/ESM loader (plugins) |
| tslog | `tslog` | Structured logging |
| Readability | `@mozilla/readability` | HTML article extraction |
| linkedom | `linkedom` | Server-side DOM |
