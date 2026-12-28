# 0029. One launcher at the repository root runs the whole development stack

- **Status:** Accepted
- **Date:** 2026-12-08
- **Scope:** Ticket #200 (one command runs the whole application).

## Context

A local run of the application has ten parts:

- Laravel's server, its queue worker and Reverb;
- the gateway in front of three Vite servers;
- three AI services, each in its own `.venv`.

Each part had its own way to start, and the PHP upload limits applied only to some of them. The keys shared between Laravel and each AI service, and the Reverb key between Laravel and each frontend, were copied by hand. A missing piece showed up later as a broken page instead of at startup. Ticket #200 asks for:

- one command that checks everything first and starts every part, with one shared way to start PHP;
- a health table;
- a way to stop the run from another terminal;
- a secrets sync that never prints a value.

## Decision

- **A root `package.json` with no dependencies** runs `tools/dev/cli.mjs`, which uses Node's built-in modules only. Its commands are `dev`, `stop`, `doctor` and `secrets:sync`. `frontend/dev-all.mjs` reuses the same frontend job list and supervisor.
- **Fixed ports.** A busy port stops the run before anything starts, naming the process that holds it. The launcher never moves to another port and never kills a process it did not start.
- **One process group per part.**
  - Each part's lines are prefixed in the terminal and copied to `.dev/logs/<part>.log`.
  - `.dev/state.json` records each process by PID and start time, so `npm run stop` signals only the processes this run started.
  - When an essential part stops (backend, queue, Reverb or a frontend), every part stops. When an AI service stops, the launcher warns and keeps the rest running.
- **One shared PHP part.**
  - `tools/dev/php-server.mjs` is the only code that starts `php artisan serve`. It loads `backend/php/uploads.ini` through `PHP_INI_SCAN_DIR`, refuses to start when PHP's limits are below the app's upload rules, and creates the `public/storage` link.
  - Since 2026-12-28 it also starts several workers (`SERVER_WORKERS`), so one long request, such as an answer of the assistant, no longer holds up every other page. `PHP_CLI_SERVER_WORKERS` sets another number. PHP calls these workers experimental and not for production, which this server is not for either. The E2E stacks keep one worker, as before.
  - A test over the whole repository fails on any other place that starts the server.
  - CI's servers are the E2E stacks', which start through the same part, so the workflow keeps no copy of the limits.
- **Keys live once, outside the repository.**
  - The shared keys are kept in `~/.config/damascene-art/ai-secrets.env`. `secrets:sync` copies each pair into both `.env` files, and copies the Reverb key into each frontend, printing key names only. It also copies the Jev key from `jev.env` into `backend/.env` ([ADR 0052](0052-laravel-calls-jev-for-review-emotions.md)).
  - Everything the launcher prints passes through one redactor.
  - The Gemini keys stay manual.
- **`doctor` repeats the checks without starting anything.** While a run is live it also shows the health of what that run started. It exits non-zero on any problem.

## Alternatives rejected

- **`concurrently`, `npm-run-all` or a Procfile runner (foreman, honcho, overmind).**
  - Each adds a dependency or a tool to install.
  - None checks keys, upload limits or health.
  - None stops only the processes it started.
- **Docker Compose.** The AI services run on the laptop's CUDA GPU from their own virtual environments, and the frontends rely on Vite's file watching. Containers would add GPU passthrough and volume mounts to every development run. Deployment can still choose containers in a separate decision.
- **Extend `ai-services/start-ai-services.sh`.** It covers only the AI services, and the process handling for the frontends already existed in Node. The script stays as the way to run the services on their own.
- **Pick free ports at random.** Proxies, `APP_URL` and the links people keep would move between runs.
- **Repeat the limits with `php -d` flags, setup-php `ini-values` or a workflow-wide `PHP_INI_SCAN_DIR`.** `-d` flags do not reach the server process that `artisan serve` spawns, and copies of the limits drift apart. No CI step outside the shared PHP part receives uploads, so CI needs no setting of its own.
