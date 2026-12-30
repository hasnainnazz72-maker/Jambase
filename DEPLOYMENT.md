# MNG MUSIC — Fresh Launch Deployment Guide

This guide covers deploying the clean **MNG MUSIC** (ETB-only) installation to a new hosting server and domain without modifying or deleting the legacy archive (`data/`).

## 1. Environment Configuration
1. Copy `.env.example` to `.env` on the new server:
   ```bash
   cp .env.example .env
   ```
2. Fill in your real values (never commit `.env`):
   - `NODE_ENV=production`
   - `PORT=3000`
   - `APP_URL=https://your-new-domain.com`
   - `PUBLIC_BASE_URL=https://your-new-domain.com`
   - `VITE_APP_URL=https://your-new-domain.com`
   - `ALLOWED_ORIGINS=https://your-new-domain.com,https://www.your-new-domain.com`
   - `DATABASE_DIR=data_fresh` (or a persistent absolute volume path, e.g. `/var/lib/mng-music/data`)
   - `ADMIN_USERNAME=admin`
   - `ADMIN_PASSWORD=<strong-unique-password>`
   - `CBE_BANK_NAME`, `CBE_ACCOUNT_NUMBER`, `CBE_ACCOUNT_HOLDER`
   - `TELEGRAM_SUPPORT_USERNAME`, `TELEGRAM_SUPPORT_LINK` (optional; can also be updated in Admin Panel)

## 2. Clean Production Database
- On first startup, the server automatically creates a fresh database in `DATABASE_DIR` (`data_fresh/database.json`) with:
  - `0` registered users
  - `0` active users
  - `0` deposits and `0` withdrawals
  - `0` referral rewards
  - `0` ETB transactions
  - `0` tickets and `0` activity logs
- The old archive directory (`data/`) is **not** read, modified, or deleted by the fresh installation. Do not copy `data/` onto the new production server.

## 3. Install, Build & Start
```bash
npm ci
npm run build
npm start
```
The production server serves the compiled frontend and API on `0.0.0.0:$PORT` (default `3000`). Confirm readiness with:
```bash
curl http://127.0.0.1:3000/api/health
```

## 4. Domain & SSL Reverse Proxy

### Option A: Caddy (Automatic HTTPS / Let's Encrypt)
```caddyfile
your-new-domain.com, www.your-new-domain.com {
    reverse_proxy 127.0.0.1:3000
}
```

### Option B: Nginx + Certbot
```nginx
server {
    listen 80;
    server_name your-new-domain.com www.your-new-domain.com;

    client_max_body_size 64M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_read_timeout 86400;
    }
}
```
Then enable HTTPS:
```bash
sudo certbot --nginx -d your-new-domain.com -d www.your-new-domain.com
```
Note: `proxy_buffering off;` keeps the Admin Panel live SSE event stream (`/api/admin/events`) instant.

## 5. Post-Launch Checklist
1. Log in to `/admin` using `ADMIN_USERNAME` and `ADMIN_PASSWORD`.
2. Confirm all counters start at `0` (Total Users, Active Users, Total Deposits, Total Withdrawals, Referral Rewards, ETB Transactions).
3. Verify your real Ethiopian local bank deposit details appear under **ETB Finance & Settings**.
4. Configure Telegram support handle (if used) and publish your initial concert passes in **Concert & Ticket Hub**.
5. Test one member registration, invite link domain, deposit submission, and withdrawal flow before opening publicly.
