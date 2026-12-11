# Deploy PrivacyGuard on free hosting

This puts PrivacyGuard on the internet with one link anyone can open:

- **Website:** Vercel (free Hobby plan), for example `https://privacyguard.vercel.app`.
- **API:** your own free Oracle Cloud VM with Docker, behind Caddy, which gets an HTTPS certificate on its own. The address is the VM's IP with dashes plus `.sslip.io`, for example `https://203-0-113-10.sslip.io`. sslip.io resolves that name to that IP, so no domain has to be bought.

The hosted build differs from the local app in three ways (see D-053 to D-055 in [DECISIONS.md](DECISIONS.md)):

- Files travel over HTTPS to your server and are deleted after 2 hours, or sooner with "Purge".
- The server keeps no key history. Each browser keeps its own, encrypted with that visitor's password or device lock. Another browser or device has a separate history.
- Everyone who has the link uses the same server, so use it for synthetic or test data, as with the local app.

You need a GitHub account, an Oracle Cloud account (sign-up asks for a card to check identity; Always Free resources are not charged) and a Vercel account. You create and sign in to each one yourself.

## 1. Create the Oracle VM

1. Sign up at [cloud.oracle.com](https://cloud.oracle.com). Choose a home region near you; it cannot be changed later.
2. Open **Compute > Instances > Create instance**.
   - **Image:** Canonical Ubuntu 24.04.
   - **Shape:** Ampere `VM.Standard.A1.Flex` with 2 to 4 OCPUs and 12 to 24 GB memory. Up to 4 OCPUs and 24 GB in total are Always Free.
   - **Networking:** create a new virtual cloud network with a public subnet and keep "Assign a public IPv4 address" on.
   - **SSH keys:** choose "Generate a key pair" and download the private key.
3. Click **Create**. If Oracle answers "Out of capacity", pick another availability domain, use fewer OCPUs or try again later.
4. Note the instance's **Public IP address**.

## 2. Open ports 80 and 443

1. On the instance page open the **Subnet**, then its **Default Security List**.
2. **Add Ingress Rules** twice: source CIDR `0.0.0.0/0`, IP protocol TCP, destination port `80`, then the same for `443`.

## 3. Start the API on the VM

From Windows PowerShell (replace the key path and the IP):

```powershell
icacls "$HOME\Downloads\ssh-key.key" /inheritance:r /grant:r "$($env:USERNAME):(R)"
```

```powershell
ssh -i "$HOME\Downloads\ssh-key.key" ubuntu@203.0.113.10
```

On the VM:

```bash
git clone https://github.com/Zarrar48/PrivacySafeguard.git
cd PrivacySafeguard/deploy/oracle
bash setup.sh
exit
```

`setup.sh` opens ports 80 and 443 in the VM's own firewall and installs Docker. Log in again, then:

```bash
cd PrivacySafeguard/deploy/oracle
cp .env.example .env
nano .env
```

Set `PG_API_DOMAIN` to your IP with dashes and `.sslip.io` (`203-0-113-10.sslip.io`). Leave `PG_CORS_ORIGINS` as it is for now; step 5 sets it. Save with Ctrl+O, Enter, Ctrl+X, then start it:

```bash
docker compose up -d --build
```

The first build takes several minutes. Check it:

```bash
curl https://203-0-113-10.sslip.io/health
```

The answer is `{"status":"ok","version":"1.0.0","mode":"hosted"}`. If the certificate is not ready yet, wait a minute and look at `docker compose logs caddy`.

If the repository is private, clone it with a GitHub personal access token or make the VM a deploy key.

## 4. Put the website on Vercel

1. Sign in at [vercel.com](https://vercel.com) with GitHub. Vercel can only import repositories your GitHub account can reach; if the repository belongs to someone else, fork it first.
2. **Add New > Project**, import the repository.
3. **Root Directory:** `frontend`. Vercel finds Vite and reads `frontend/vercel.json`.
4. **Environment Variables:**

   | Name | Value |
   |---|---|
   | `VITE_HOSTED` | `true` |
   | `VITE_API_BASE_URL` | `https://203-0-113-10.sslip.io` |

5. **Deploy**, then copy the address Vercel gives, for example `https://privacyguard.vercel.app`.

The build puts the API address into the page's Content-Security-Policy, so the page can only talk to its own origin and that API.

## 5. Let the website call the API

On the VM, set `PG_CORS_ORIGINS` in `deploy/oracle/.env` to the Vercel address (no trailing slash; separate several with commas), then:

```bash
docker compose up -d
```

Open the Vercel link. The header should say "Backend connected". That link is the one to share.

## Updating

- **Website:** every push to the repository's main branch redeploys on Vercel.
- **API:** on the VM, run `bash deploy/oracle/update.sh` inside the repository.
- **A new Vercel or custom domain:** add it to `PG_CORS_ORIGINS` and run `docker compose up -d`.

## Settings

`deploy/oracle/.env` also takes `PG_MAX_UPLOAD_MB` (200), `PG_MAX_DECRYPT_MB` (1024) and `PG_CRYPTO_WORKERS` (4). Caddy accepts request bodies up to 201 MiB, and 1025 MiB for `/api/v1/decrypt`; raise those in `deploy/oracle/Caddyfile` if you raise the limits.

## Troubleshooting

| Symptom | Check |
|---|---|
| `curl` to the API times out | Both ingress rules in step 2, and that `setup.sh` ran |
| Caddy logs a certificate error | Port 80 must be reachable from the internet for the first certificate |
| "Backend offline" on the website | `PG_CORS_ORIGINS` matches the Vercel address exactly, and `VITE_API_BASE_URL` starts with `https://` |
| The device lock says it cannot protect keys | That browser or authenticator has no WebAuthn PRF support; use a password |
| Saved keys are missing | Keys live in the browser that encrypted the file. Use the downloaded `.key` file elsewhere |
