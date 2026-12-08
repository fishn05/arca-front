# CI/CD on DCISM with GitHub Actions

This guide covers testing a project in GitHub Actions, building an artifact, and shipping that exact build to DCISM over SSH. Pull requests run CI only. Pushes to `main` (and manual runs from `main`) also deploy.

The workflow template below is built for static sites, though the SSH key, secret, and artifact setup works for server apps too. Section 9 covers what changes when you need a running backend process.

## 1. Gather your details first

Before writing any YAML, confirm the basics for the project you're deploying. Replace `YOUR_USERNAME`, `YOUR_PROJECT`, `SSH_HOST`, and `SSH_PORT` in the examples below with your actual values.

- **Public URL:** Usually `https://YOUR_PROJECT.dcism.org/`
- **SSH host and port:** Check with DCISM. The original setup used `ver.dcism.org` on port `22072`, though the web hostname and SSH hostname aren't always the same.
- **Deployment account:** Your DCISM username (`YOUR_USERNAME`).
- **Document root or release directory:** The full server path from the hosting panel, verified with `pwd -P`.
- **Production branch and build directory:** `main` and `dist/` in this guide (swap in `out/`, `build/`, etc. if your tool uses something else).
- **Runtime and commands:** Node version, install command, test command, and build command.

You'll bounce between three places while setting this up: your own machine (creating keys, testing SSH, pushing workflow changes), the DCISM terminal (authorizing the key and checking folder permissions), and GitHub (storing secrets and watching runs).

## 2. Set up hosting on DCISM

In the DCISM hosting panel, pick or create your domain and choose the hosting mode that matches what you're deploying:

- **Static HTML + JavaScript:** Plain HTML/JS, or React/Vue/Vite builds that compile down to static files. Node runs in GitHub Actions during the build; Apache serves the output.
- **Custom application hosting (Node.js, .NET, Java):** Anything that needs a live server process, SSR, or API routes.

Grab the domain's document root from the panel (something like `/data/users/YOUR_USERNAME/YOUR_PROJECT.dcism.org`), then SSH in from your machine to make sure the directory actually works for your account:

```bash
ssh -p SSH_PORT YOUR_USERNAME@SSH_HOST
```

Once you're in:

```bash
cd /data/users/YOUR_USERNAME/YOUR_PROJECT.dcism.org
pwd -P
test -w . && echo 'Directory is writable'
command -v rsync
ls -ld .
```

You want `cd` to work, `Directory is writable` to print, and `command -v rsync` to return a path. If `rsync` is missing or you don't have write access, ask DCISM to fix it rather than changing ownership or ACLs yourself, since Apache also needs to traverse parent folders and read the files you upload.

Save the `pwd -P` output for later. If your app stores uploads, SQLite databases, or server secrets, keep them outside the static build folder so a deploy never touches them.

## 3. Create a deployment SSH key

GitHub Actions needs a keypair to log into DCISM unattended. Keep the private key out of git and chat logs, and use a separate keypair per project so you can revoke one without breaking everything else.

On your computer, generate an Ed25519 key with an empty passphrase (trying to unlock a passphrase-protected key inside a CI runner isn't worth the trouble here):

```bash
mkdir -p ~/.ssh
chmod 700 ~/.ssh
ssh-keygen -t ed25519 -f ~/.ssh/dcism_project_deploy -C 'dcism-project-actions' -N ''
```

Print the public key and copy the whole line:

```bash
cat ~/.ssh/dcism_project_deploy.pub
```

In your DCISM terminal, make sure `~/.ssh` and `authorized_keys` exist with locked-down permissions, then append that line to `~/.ssh/authorized_keys` (don't overwrite what's already there):

```bash
mkdir -p ~/.ssh
chmod 700 ~/.ssh
touch ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
```

If the DCISM hosting panel has its own key import or **Authorize** button, complete that too. Note that `~/.ssh/authorized_keys` on DCISM usually lives under `/data/users/YOUR_USERNAME`, not your local home folder. (If you already generated a keypair on the server instead, that works fine too: append its `.pub` file to `authorized_keys` and put the matching private key in GitHub Secrets.)

### Verify the server host key and login

Get the server's expected SSH host-key fingerprint from DCISM through a trusted channel, connect once from your computer, and compare the fingerprint before accepting it. Then test the new deploy key directly:

```bash
ssh -p SSH_PORT -i ~/.ssh/dcism_project_deploy \
  -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes \
  YOUR_USERNAME@SSH_HOST true
```

If it exits cleanly with no output, you're good. `Permission denied` usually means the public key isn't in `authorized_keys` for that user or the private key has a passphrase.

Next, pull the saved host entry from your local `known_hosts` (include the square brackets for non-standard ports; omit them for port 22):

```bash
ssh-keygen -F '[SSH_HOST]:SSH_PORT'
```

You want a single `ssh-ed25519` line looking like this (a hashed `|1|` entry works too, just skip any `#` comment lines):

```text
[SSH_HOST]:SSH_PORT ssh-ed25519 SERVER_PUBLIC_HOST_KEY
```

If you don't have a saved entry yet, ask DCISM for it. You can grab it with `ssh-keyscan`, though you still need to check its fingerprint against a trusted source before relying on it. ([OpenSSH keygen](https://man.openbsd.org/ssh-keygen) / [OpenSSH keyscan](https://man.openbsd.org/ssh-keyscan))

## 4. Add the GitHub secrets

In your GitHub repo, go to **Settings -> Secrets and variables -> Actions -> New repository secret** and add all six:

| Secret | Value |
| --- | --- |
| `DCISM_HOST` | SSH hostname only |
| `DCISM_PORT` | SSH port number |
| `DCISM_USER` | Deployment username |
| `DCISM_DEPLOY_PATH` | Absolute path from `pwd -P` in section 2 |
| `DCISM_SSH_KEY` | Full contents of `~/.ssh/dcism_project_deploy`, including `BEGIN`/`END` lines and line breaks |
| `DCISM_KNOWN_HOSTS` | Verified host-key line for the host and port |

Paste `DCISM_HOST`, `DCISM_PORT`, `DCISM_USER`, and `DCISM_DEPLOY_PATH` as single lines with no quotes or trailing spaces. The workflow strips accidental trailing CR/LF characters from `DCISM_DEPLOY_PATH`, but keeping it clean avoids surprises. Keep all internal line breaks intact in `DCISM_SSH_KEY`. ([GitHub Actions secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets))

If you'd rather scope these to a GitHub environment (like `production`) for approval gates, create the environment and add `environment: production` to the `deploy` job. ([GitHub deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments))

## 5. Check your build locally

Before putting commands in CI, run them on your own machine and inspect the output folder. For an npm project with a `package-lock.json`, that's usually:

```bash
npm ci
npm test
npm run build
```

For Vite, expect `dist/` with `index.html` and hashed assets. For Next.js static export, expect `out/`. If you have a linter, type-check, or browser test suite, run it before uploading the artifact.

Remember that any `VITE_*` or public build-time variables you pass during `npm run build` end up baked into the browser bundle. Server credentials belong on the server, never in the build step.

## 6. Add the GitHub Actions workflow

Put this in `.github/workflows/deploy.yml` (adjust `BUILD_DIR`, Node version, and test/build commands to fit your project). Both artifact actions share the same name (`site-build`) so `deploy` downloads the exact build that `build` just tested.

The action versions below were checked on 3 December 2026. Check their release notes if you're setting this up much later: [Checkout](https://github.com/actions/checkout), [Node setup](https://github.com/actions/setup-node), [Artifact upload](https://github.com/actions/upload-artifact), [Artifact download](https://github.com/actions/download-artifact). ([Sharing artifacts between jobs](https://docs.github.com/en/actions/tutorials/store-and-share-data))

```yaml
name: CI and DCISM deployment

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read

env:
  BUILD_DIR: dist

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: '24'
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run build
      - run: test -s "$BUILD_DIR/index.html"
      - uses: actions/upload-artifact@v7
        with:
          name: site-build
          path: ${{ env.BUILD_DIR }}/
          if-no-files-found: error
          retention-days: 7

  deploy:
    name: Deploy to DCISM
    needs: build
    if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')
    runs-on: ubuntu-latest
    concurrency:
      group: dcism-production
      cancel-in-progress: false
    steps:
      - uses: actions/download-artifact@v8
        with:
          name: site-build
          path: ${{ env.BUILD_DIR }}/
      - name: Publish the tested artifact
        shell: bash
        env:
          DCISM_HOST: ${{ secrets.DCISM_HOST }}
          DCISM_PORT: ${{ secrets.DCISM_PORT }}
          DCISM_USER: ${{ secrets.DCISM_USER }}
          DCISM_DEPLOY_PATH: ${{ secrets.DCISM_DEPLOY_PATH }}
          DCISM_SSH_KEY: ${{ secrets.DCISM_SSH_KEY }}
          DCISM_KNOWN_HOSTS: ${{ secrets.DCISM_KNOWN_HOSTS }}
        run: |
          for name in DCISM_HOST DCISM_PORT DCISM_USER DCISM_DEPLOY_PATH DCISM_SSH_KEY DCISM_KNOWN_HOSTS; do
            if [[ -z "${!name}" ]]; then
              echo "::error::Missing GitHub Actions secret: $name"
              exit 1
            fi
          done
          deploy_path="$DCISM_DEPLOY_PATH"
          while [[ "$deploy_path" == *$'\r' || "$deploy_path" == *$'\n' ]]; do
            deploy_path=${deploy_path%?}
          done
          deploy_path=${deploy_path%/}
          if [[ "$deploy_path" != /* || "$deploy_path" != *[!/]* || "$deploy_path" == *[[:cntrl:]]* ]]; then
            echo "::error::DCISM_DEPLOY_PATH must be a single absolute path to the application document root."
            exit 1
          fi
          test -s "$BUILD_DIR/index.html"

          umask 077
          ssh_dir=$(mktemp -d "$RUNNER_TEMP/dcism-ssh.XXXXXX")
          trap 'rm -rf -- "$ssh_dir"' EXIT
          printf '%s\n' "$DCISM_SSH_KEY" > "$ssh_dir/key"
          printf '%s\n' "$DCISM_KNOWN_HOSTS" > "$ssh_dir/known_hosts"

          ssh_args=(
            -p "$DCISM_PORT"
            -i "$ssh_dir/key"
            -o BatchMode=yes
            -o IdentitiesOnly=yes
            -o StrictHostKeyChecking=yes
            -o "UserKnownHostsFile=$ssh_dir/known_hosts"
            -o GlobalKnownHostsFile=/dev/null
            -o ConnectTimeout=15
          )
          target="$DCISM_USER@$DCISM_HOST"
          ssh "${ssh_args[@]}" -- "$target" '
          set -eu
          IFS= read -r deploy_path
          if ! command -v rsync >/dev/null; then
            echo "rsync is required on the DCISM server." >&2
            exit 1
          fi
          if [ ! -d "$deploy_path" ]; then
            echo "The application document root does not exist in the SSH session." >&2
            exit 1
          fi
          if [ ! -w "$deploy_path" ]; then
            echo "The deployment account cannot write to the application document root." >&2
            exit 1
          fi
          ' <<< "$deploy_path"

          printf -v ssh_command '%q ' ssh "${ssh_args[@]}"
          rsync -rtz --secluded-args --delay-updates -e "$ssh_command" -- "$BUILD_DIR/" "$target:$deploy_path/"
```

A few things to know about how this behaves:

- **Concurrency:** The `dcism-production` group keeps two deploys from stepping on each other, and `cancel-in-progress: false` lets a running deploy finish instead of killing it mid-sync. If you have multiple workflows deploying to the same directory, give them the same concurrency group. GitHub will still collapse multiple pending runs into the latest one, so double-check which commit actually ran. ([GitHub concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency))
- **Hidden files:** `upload-artifact` skips dotfiles like `.htaccess` by default. If you need them deployed, set `include-hidden-files: true` and make sure no sensitive dotfiles sit inside `$BUILD_DIR`. ([Artifact hidden files](https://github.com/actions/upload-artifact#uploading-hidden-files))
- **Trailing slash and stale files:** `"$BUILD_DIR/"` copies the contents of the directory straight into `$deploy_path/`, without deleting old files already on the server. That protects host-managed files and keeps old hashed chunks working during a rollout, at the cost of accumulating stale assets over time. Don't turn on `--delete` without testing `rsync --dry-run --delete` first and explicitly excluding anything persistent. ([Rsync options](https://download.samba.org/pub/rsync/rsync.1))
- **Partial failures:** `--delay-updates` stages files before swapping them into place, which helps, but it's not a true atomic symlink switch. If `rsync` dies halfway through, fix the issue and re-run the deploy.

## 7. Run the first deployment

Push the workflow on a branch and open a PR against `main`:

```bash
git switch -c ci/dcism-deployment
git add .github/workflows/deploy.yml
git commit -m 'ci: test build and deploy to DCISM'
git push -u origin ci/dcism-deployment
```

On the PR, `build` should pass, `site-build` should show up under **Artifacts**, and `deploy` should be skipped. Merge the PR, then watch **Actions -> CI and DCISM deployment** on `main` until both jobs go green.

Once it passes, open your public URL in a browser. Check that assets load cleanly, test a direct reload on a nested route if you use client-side routing, and verify any real backend API calls (mocked browser tests won't catch a misconfigured production API URL).

For manual deploys later, open the workflow in **Actions**, click **Run workflow**, and pick `main`. (The workflow file has to exist on the default branch before GitHub shows that button.) Note that **Re-run failed jobs** runs the same commit again; if you pushed a fix to the workflow file itself, you need a fresh commit/run. ([Manual workflow runs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) / [Rerunning workflows](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs))

## 8. Troubleshooting by stage

When a step fails in GitHub Actions, scroll to the last error in the log. GitHub prints the entire `run:` block at the top of the step output, which makes it look like the `for name in ...` loop failed even when the actual error is at the bottom.

| Symptom | Likely cause | What to check |
| --- | --- | --- |
| Install, test, or build fails | Broken lockfile, Node mismatch, or bad build env | First failing command in the `build` job |
| `Missing GitHub Actions secret` | Empty or misnamed secret | Exact spelling and repo vs. environment scope |
| Connection timeout or refused | Wrong host/port or firewall | `DCISM_HOST`, `DCISM_PORT`, and whether GitHub runners can reach DCISM |
| `Host key verification failed` | Mismatched `known_hosts` line | Hostname, bracketed port, and key type in `DCISM_KNOWN_HOSTS` |
| `Permission denied (publickey,password)` | SSH rejected the key | `DCISM_USER`, `~/.ssh/authorized_keys`, keypair match, or accidental passphrase |
| Key loading or `libcrypto` error | Mangled private key | Full `BEGIN`/`END` block and intact line breaks in `DCISM_SSH_KEY` |
| `document root does not exist` | Wrong path or extra whitespace | Compare `DCISM_DEPLOY_PATH` with `pwd -P` on DCISM |
| `cannot write to the application document root` | Server permissions | Ownership, group, or ACLs on the target folder |
| `rsync` unavailable or unsupported option | Missing or old `rsync` on server | Ask DCISM to install or update `rsync` |
| Artifact unavailable | Name mismatch or retention expired | `upload-artifact` and `download-artifact` `name` fields |
| Deploy passes, site returns `503` | Hosting mode or backend process down | Static vs. runtime mode in panel, proxy target, Apache error log |
| Site returns `403` | Apache can't read files | File read permissions, parent folder execute bit, Apache rules |
| Root works, nested routes return `404` | Missing static route or SPA fallback | Static export config or DCISM-approved Apache fallback |
| Blank page or `404` on JS/CSS | Wrong base path or missing assets | Browser console, Vite `base` config, contents of `site-build` |

### Quick checks on DCISM

If Actions says the path doesn't exist or isn't writable, SSH in and check:

```bash
cd /data/users/YOUR_USERNAME/YOUR_PROJECT.dcism.org
pwd -P
test -w . && echo 'Directory is writable'
ls -ld . index.html
ls -la
```

Compare `pwd -P` character-for-character with `DCISM_DEPLOY_PATH` in GitHub Secrets.

### Comparing SSH key fingerprints

If key auth fails and you want to be sure the private key matches what's authorized on DCISM, compare fingerprints (without printing any private key material):

```bash
# On your machine:
ssh-keygen -y -P '' -f ~/.ssh/dcism_project_deploy | ssh-keygen -lf -

# On DCISM:
ssh-keygen -lf ~/.ssh/authorized_keys
```

### Checking HTTP responses

```bash
curl -I https://YOUR_PROJECT.dcism.org/
curl -I https://YOUR_PROJECT.dcism.org/index.html
```

If you see a `503` paired with a secondary `403` on an `ErrorDocument`, fix the underlying `503` first (usually a missing or crashed proxy backend) using the Apache error log, then fix the error page permissions. When emailing DCISM support, give them the domain, timestamp, HTTP status, document root path, whether `index.html` is there, and ask for the Apache error log lines around that time. ([Apache proxy docs](https://httpd.apache.org/docs/2.4/mod/mod_proxy.html))

## 9. Server applications (Node.js, .NET, Java)

The build, artifact, and SSH transport stay the same, but static `index.html` checks won't cut it if you're running a backend process. Before adapting the workflow, get these from DCISM:

- **Hosting mode and runtime version** selected in the panel
- **Release directory** and **startup command**
- **Listening address/port** and how Apache proxies to it
- **Process management** (how to start, restart, check status, and read logs)
- **Runtime env vars / secrets** and **persistent storage paths** (uploads, DBs, backups)
- **Health check endpoint** to verify the app came back up

Make sure your build artifact includes everything needed to run (or bundles production dependencies). Because `upload-artifact` and `download-artifact` zip files and strip executable permission bits, wrap the release in a `.tar` if you need file modes preserved. ([Artifact file permissions](https://github.com/actions/download-artifact#maintaining-file-permissions))

After `rsync` finishes, run DCISM's restart/activation command over SSH and hit your health endpoint before marking the deploy green. If your app runs database migrations, plan backups and rollback order carefully, because reverting code won't automatically roll back a newer schema.

## 10. Rollbacks and reusing this setup

If a bad release hits `main`, revert it via a pull request and let the workflow build and deploy the reverted commit. Avoid blindly clicking "re-run" on an old deployment job unless you've checked what commit and artifact it points to.

Checklist before calling a new project's setup done:

- [ ] Public URL, DCISM hosting mode, and `pwd -P` destination path confirmed
- [ ] SSH host, port, and username verified
- [ ] Dedicated deploy key authorized in `~/.ssh/authorized_keys` and `DCISM_KNOWN_HOSTS` verified
- [ ] All six GitHub secrets added in the right scope (repo or environment)
- [ ] Node/runtime version, tests, build command, and `BUILD_DIR` match the project
- [ ] PR build passes and `site-build` contains what you expect
- [ ] Deploy job only runs on `main` (and shares a concurrency group if multiple workflows touch the same folder)
- [ ] Public URL, assets, nested routes, and API calls tested after the first `main` deploy
- [ ] Server apps also have a tested restart command, health check, and rollback plan
