# Production Piston host

This deployment runs Piston on a Linux VM, not in the CodeFusion Render service.
It publishes only an HTTPS Caddy proxy; Piston port 2000 is internal to the
Compose network. The proxy requires the `Authorization` header to match
`PISTON_API_KEY` before forwarding a request.

Piston's upstream deployment requires Docker and a privileged container. Its
full setup also requires Node.js and cgroup v2 (with cgroup v1 disabled). Use a
Linux VM where you control the host kernel and Docker daemon, such as an Ubuntu
Droplet or EC2 instance. Do not deploy this Piston container on a platform that
does not permit privileged containers.

## Deploy

1. Create an x86_64 Ubuntu 24.04 VM with Docker Engine and the Compose plugin.
   Allow inbound TCP 80/443 for Caddy TLS and restrict SSH to your admin IP.
   If feasible, restrict 443 to Render's outbound IP ranges as well.
   Before deploying, verify the host reports cgroup v2:

   ```sh
   stat -fc %T /sys/fs/cgroup
   docker info --format '{{.CgroupVersion}}'
   ```

   The first command should report `cgroup2fs` and the second `2`.
2. Create a DNS A record for a Piston hostname (for example,
   `piston.example.com`) pointing to the VM. Caddy uses this hostname to
   provision HTTPS certificates; ports 80 and 443 must be reachable for
   certificate issuance and renewal.
3. Copy this directory to the VM and create `.env` from `.env.example`.
   Generate the key with `openssl rand -hex 32`. Do not commit `.env`.
4. Start Piston and Caddy:

   ```sh
   docker compose up -d
   ```

5. Install the language runtimes required by CodeFusion:

   ```sh
   docker compose exec piston piston install javascript 18.15.0
   docker compose exec piston piston install typescript 5.0.3
   docker compose exec piston piston install python 3.10.0
   docker compose exec piston piston install java 15.0.2
   docker compose exec piston piston install c++ 10.2.0
   docker compose exec piston piston install c 10.2.0
   ```

   Runtime installation can take several minutes. The `piston-data` volume
   preserves installed runtimes across container restarts.

6. Verify the TLS endpoint from a machine outside the VM:

   ```sh
   curl -H "Authorization: $PISTON_API_KEY" \
     https://piston.example.com/api/v2/runtimes
   ```

   The same request without the header must return HTTP 401. Do not publish or
   port-forward `2000:2000` on the VM.

## Connect Render

Set these variables on the CodeFusion backend service in Render:

```text
PISTON_API_URL=https://piston.example.com/api/v2
PISTON_API_KEY=<the same random secret configured on the Piston VM>
PISTON_TIMEOUT=30000
NODE_ENV=production
```

Save and deploy the backend. Then check
`https://<render-backend>/api/execute/runtimes`; it should return the installed
runtime list. Execute a small program through the app and confirm its stdout in
the Output panel.

Keep the Piston key only on the VM and in Render. It is not a Vercel variable.
Vercel should continue using only `VITE_API_URL` and `VITE_SOCKET_URL` for the
Render backend.
