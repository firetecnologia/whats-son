# AgentBridge

Multi-tenant WhatsApp backend for Custom GPT Actions. Each company gets its own API Key, WhatsApp account, and complete data isolation.

## Architecture

```
Custom GPT → HTTPS REST API AgentBridge → API Key authentication
  → automatic tenant resolution → PostgreSQL → WhatsApp integration
  → agents / reviews / tests / logs
```

## Tech Stack

- Node.js LTS + TypeScript
- Fastify
- PostgreSQL
- Prisma ORM
- Zod (validation)
- Pino (logging)
- Vitest (tests)
- Docker + Docker Compose

## Quick Start

### Prerequisites

- Node.js 20+
- PostgreSQL 16+ (or Docker)
- npm

### 1. Install

```bash
cd agentbridge
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` with your settings. Critical variables:

```env
DATABASE_URL=postgresql://agentbridge:agentbridge@localhost:5432/agentbridge?schema=public
CREDENTIALS_ENCRYPTION_KEY=<64-char-hex-string>
META_APP_ID=your-meta-app-id
META_APP_SECRET=your-meta-app-secret
META_VERIFY_TOKEN=your-verify-token
META_ACCESS_TOKEN=your-access-token
META_PHONE_NUMBER_ID=your-phone-number-id
META_BUSINESS_ACCOUNT_ID=your-business-account-id
```

Generate a secure encryption key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 3. Start PostgreSQL

**With Docker:**

```bash
docker run -d --name agentbridge-postgres \
  -e POSTGRES_USER=agentbridge \
  -e POSTGRES_PASSWORD=agentbridge \
  -e POSTGRES_DB=agentbridge \
  -p 5432:5432 \
  postgres:16-alpine
```

**Without Docker:** Ensure PostgreSQL is running and create the database:

```sql
CREATE DATABASE agentbridge;
CREATE USER agentbridge WITH PASSWORD 'agentbridge';
GRANT ALL PRIVILEGES ON DATABASE agentbridge TO agentbridge;
```

### 4. Run Migrations

```bash
npx prisma migrate dev
```

### 5. Start the Server

```bash
npm run dev
```

The server starts at `http://localhost:3000`.

### 6. Create Your First Tenant

```bash
npm run tenant:create -- --name "My Company"
```

Output:

```
Tenant criado com sucesso!
  ID:   clx...
  Nome: My Company
  Status: active
```

### 7. Generate an API Key

```bash
npm run apikey:create -- --tenant-id=<tenant-id> --name="GPT Key"
```

Output:

```
API Key criada com sucesso!
  Tenant: My Company
  Nome:   GPT Key

  API Key: ab_live_XXXXXXXXXXXXXXXX

  ⚠️  Guarde esta chave. Ela não será exibida novamente.
```

### 8. Add a WhatsApp Account

```bash
npm run whatsapp:add-account \
  --tenant-id=<tenant-id> \
  --phone-number-id=<meta-phone-number-id> \
  --display-name="My Business" \
  --phone-number="+5511999999999" \
  --access-token=<meta-access-token>
```

### 9. Configure Meta Developer

1. Go to [Meta for Developers](https://developers.facebook.com)
2. Create an app (Business type)
3. Add WhatsApp product
4. Get your Phone Number ID and Business Account ID
5. Generate a temporary or permanent access token

### 10. Configure Webhook

In Meta Developer Dashboard:

1. Go to WhatsApp → Configuration → Webhook
2. Set Callback URL to: `https://your-domain.com/webhook/meta`
3. Set Verify Token to your `META_VERIFY_TOKEN`
4. Subscribe to messages

### 11. Connect to Custom GPT

In your Custom GPT's Actions configuration:

1. Set the OpenAPI schema URL to your deployed `openapi.yaml`
2. Set `servers.url` to your deployment URL (e.g., `https://your-domain.com`)
3. Add the authentication header: `X-API-Key: ab_live_...`

### 12. Test

**Health check:**

```bash
curl http://localhost:3000/health
```

**Get WhatsApp status:**

```bash
curl -H "X-API-Key: ab_live_..." http://localhost:3000/whatsapp/me
```

**List chats:**

```bash
curl -H "X-API-Key: ab_live_..." http://localhost:3000/whatsapp/chats
```

## CLI Commands

| Command | Description |
|---------|-------------|
| `npm run tenant:create -- --name "Name"` | Create a new tenant |
| `npm run apikey:create -- --tenant-id=<id>` | Generate API key |
| `npm run apikey:revoke -- --key-id=<id>` | Revoke API key |
| `npm run whatsapp:add-account -- --tenant-id=<id> ...` | Add WhatsApp account |
| `npm run tenant:list` | List all tenants |
| `npm run tenant:status -- --tenant-id=<id>` | Tenant details |
| `npm run dev:simulate-message -- --tenant-id=<id> --chat-id=<id> --text="Hi"` | Simulate inbound message (dev only) |

## API Endpoints

| Method | Path | operationId | Auth |
|--------|------|-------------|------|
| GET | /whatsapp/me | getMe | Yes |
| GET | /whatsapp/chats | listChats | Yes |
| GET | /whatsapp/chats/search | searchChats | Yes |
| GET | /whatsapp/chats/:chat_id/messages | listChatMessages | Yes |
| POST | /whatsapp/send | sendMessage | Yes |
| GET | /agents | listAgents | Yes |
| POST | /agents/design | designAgent | Yes |
| POST | /agents/test | testAgent | Yes |
| POST | /agents/review | reviewAgentTest | Yes |
| POST | /agents/activate | activateAgent | Yes |
| POST | /agents/:goal_id/pause | pauseAgent | Yes |
| POST | /agents/:goal_id/resume | resumeAgent | Yes |
| GET | /health | - | No |
| GET | /ready | - | No |

## Agent Lifecycle

1. **Design** (`designAgent`) - Create or revise agent behavior
2. **Test** (`testAgent`) - Run controlled simulation
3. **Review** (`reviewAgentTest`) - Accept or request changes
4. **Activate** (`activateAgent`) - Deploy the agent
5. **Pause/Resume** - Control active agents

## Docker Deployment

```bash
# Build and start
docker compose up -d

# Run migrations
docker compose exec agentbridge npx prisma migrate deploy

# View logs
docker compose logs -f agentbridge
```

## VPS Deployment with HTTPS

### Using Caddy (recommended)

Install Caddy:

```bash
sudo apt install -y caddy
```

Create `/etc/caddy/Caddyfile`:

```
your-domain.com {
    reverse_proxy localhost:3000
}
```

```bash
sudo systemctl reload caddy
```

### Using Nginx

```nginx
server {
    listen 443 ssl;
    server_name your-domain.com;

    ssl_certificate /etc/letsencrypt/live/your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;

    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### Railway / Render / Fly.io

The app is provider-agnostic. Set environment variables in your platform's dashboard and deploy.

## Testing

Tests require PostgreSQL. Start a test database:

```bash
docker run -d --name agentbridge-test-db \
  -e POSTGRES_USER=agentbridge \
  -e POSTGRES_PASSWORD=agentbridge \
  -e POSTGRES_DB=agentbridge_test \
  -p 5433:5432 \
  postgres:16-alpine
```

Update `.env` test URL or create `.env.test`:

```env
DATABASE_URL=postgresql://agentbridge:agentbridge@localhost:5433/agentbridge_test?schema=public
```

Run tests:

```bash
npm test
```

## Limitations of WhatsApp Cloud API

- **No arbitrary chat history:** The WhatsApp Cloud API does not provide an endpoint to download previous chat history. Chats and messages appear in AgentBridge only as they flow through the webhook.
- **Chats start empty:** When you first connect, `listChats` and `listChatMessages` will return empty results. Data accumulates as messages are received.
- **Groups have limitations:** Group messages may have different webhook payloads and some features may not be fully supported.
- **No media in v1:** This version only supports text messages.
- **Rate limits:** Meta imposes rate limits on the WhatsApp Cloud API. The backend handles 429 responses with retry logic.

## Security

- API keys are stored as SHA-256 hashes
- WhatsApp credentials are encrypted with AES-256-GCM
- Tenant isolation is enforced on every query
- All sensitive data is redacted from logs
- Helmet security headers enabled
- CORS configurable per deployment
- Request rate limiting per API key
- Audit logging for all critical operations

## Backup

```bash
# PostgreSQL backup
pg_dump -U agentbridge agentbridge > backup_$(date +%Y%m%d).sql

# Restore
psql -U agentbridge agentbridge < backup_20260101.sql
```

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `NODE_ENV` | No | development/test/production (default: development) |
| `PORT` | No | Server port (default: 3000) |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `CREDENTIALS_ENCRYPTION_KEY` | Yes | 64-char hex key for AES-256-GCM |
| `META_APP_ID` | Yes | Meta App ID |
| `META_APP_SECRET` | Yes | Meta App Secret |
| `META_VERIFY_TOKEN` | Yes | Webhook verify token |
| `META_ACCESS_TOKEN` | Yes | WhatsApp Cloud API access token |
| `META_PHONE_NUMBER_ID` | Yes | Phone Number ID from Meta |
| `META_BUSINESS_ACCOUNT_ID` | Yes | WhatsApp Business Account ID |
| `WHATSAPP_PROVIDER` | No | meta/mock (default: meta) |
| `LOG_LEVEL` | No | trace/debug/info/warn/error/fatal |
| `CORS_ORIGIN` | No | CORS origin (default: *) |
| `RATE_LIMIT_MAX` | No | Global rate limit max (default: 100) |

## Project Structure

```
agentbridge/
├── src/
│   ├── app.ts              # Fastify app setup
│   ├── server.ts           # Entry point
│   ├── config/             # Environment, database, logger
│   ├── auth/               # API Key authentication
│   ├── common/             # Errors, crypto, health routes
│   ├── whatsapp/           # WhatsApp provider abstraction
│   ├── chats/              # Chat listing/search
│   ├── messages/           # Message sending/ingestion
│   ├── agents/             # Agent lifecycle management
│   ├── audit/              # Audit logging
│   └── webhooks/           # Meta webhook handler
├── prisma/
│   └── schema.prisma       # Database schema
├── scripts/                # CLI admin tools
├── tests/                  # Vitest test suite
├── docker/                 # Docker configuration
├── openapi.yaml            # OpenAPI 3.1 specification
└── docker-compose.yml      # Docker Compose setup
```
