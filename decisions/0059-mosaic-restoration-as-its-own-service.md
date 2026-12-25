# 0059. The mosaic restoration engine runs as its own local service

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `ai-services/mosaic-restore/` and how the application starts it (#412, ticket #413). Laravel's queue, private storage and customer API are ticket #414, in ADR 0060.

## Context

A customer photographs a mosaic box with a missing part, paints over the damage, and gets a picture of the box restored. The engine that does it was written by our project colleague. It finds the pattern on the lid and continues it with plain image processing: Python with NumPy, OpenCV, SciPy and the CPU build of torch. It uses no trained model, key, internet connection or graphics card, and a picture costs nothing.

Three of its properties decide how it can be run:

- **It is slow and uneven.** On the development laptop a picture took from 5 seconds to 5.5 minutes, with about 0.9 GB of memory.
- **It pins its packages.** Its results were checked with NumPy 1.26.4 and OpenCV 4.11. Visual search runs on NumPy 2.1 and a CUDA build of torch.
- **It is a chain of versions.** Each step builds on the one before it, and a manifest of file hashes (`engine/ACTIVE.sha256`) says which files make one release. Changing one file can change results that were checked by eye.

Customers' photos are private, so nothing about a restoration may reach another customer or the internet.

## Decision

- **Its own service.** `ai-services/mosaic-restore/` is a FastAPI service with its own virtual environment, on port 18004. Laravel is its only caller. It takes connections from this machine only, does not start without `MOSAIC_SERVICE_API_KEY`, and answers with fixed codes, never with text for customers.
- **Submit, then ask.** `POST /restorations` answers at once with an id, and the caller asks for the result. No request stays open for the length of a restoration.
- **One picture at a time, in a process of its own.** The service starts `app/worker.py` for each picture, in its own process group. A second picture is answered `busy`; the waiting line belongs to Laravel. Past the time limit, on a cancel and when the service stops, the whole group is ended. Stopping a thread that is inside NumPy or OpenCV is not possible, and a crash there would take the service down with it.
- **Nothing stays on disk.** A job's files live in one folder under the service's `.work/`, which only this user can read, and the folder is deleted after every job, failed ones included. A start clears what a crash left behind. It is not `/tmp`, which is a small memory disk on the laptop. Finished results stay in memory for a limited time and number, so a restart forgets them and Laravel sends the picture again.
- **The engine is kept, not rewritten.** Its code is copied into `engine/` without the experiment pictures and changed only where this service needs it: damage as a separate mask, corners marked by the customer, and a shorter running time. Each change is checked against the colleague's version and gets a new manifest. The service compares the files with that manifest at startup and for every picture. A file that does not match stops restorations with `engine_mismatch`, rather than giving results nobody checked.
- **The application runs without it.** `npm run dev` starts it with the other services. When its key or environment is missing or does not match, the launcher leaves it out with a warning and starts the rest, while `npm run doctor` still reports the problem. The other AI services are required.
- **No route in the public gateway.** `serve_all.py` starts the service but does not route to it, because that gateway can be opened to the internet for a test.

## Measured

> **To be filled by the engine half of ticket #413.** Until these numbers are here, the ones under Context are the colleague's version before our changes, and the shorter fit is not yet justified.

- Time per picture, before and after the shorter fit:
- Difference between the results of the shorter and the original fit:
- Boxes restored without marked corners, and with them:
- Memory of one worker at its peak:
- Largest picture size, and why:

## Alternatives rejected

- **A command inside Laravel's queue worker.** It needs no port or key. But PHP would then own the Python environment, the time limit, and ending a hung worker with everything it started, and `npm run doctor` would have no health address to ask. The other AI features already share one shape (a service, a key, a health check, a part of the launcher), and this keeps it.
- **Inside the visual-search service.** One service less to run, but the two need different NumPy versions, a restoration would compete with customers' searches for minutes, and a fault in the engine would take search down.
- **A paid picture model** (such as the Gemini model of scene generation, ADR 0026). It costs money per picture, sends a customer's private photo to another company, and invents a plausible pattern instead of continuing the one on the box. #412 leaves it out.
- **Rewriting the engine.** A shorter engine would be easier to maintain, but its results were checked picture by picture, and a rewrite would need all of that again before the defense. It is possible later behind the same API.

## Consequences

- One more virtual environment on the laptop, about 1.3 GB.
- The API can be tested without the engine: its tests use a small fake worker and run on GitHub without torch, OpenCV or a graphics card. They do not show that a restoration looks right. The engine's own tests show that, on the laptop.
- Any change under `engine/` needs a new manifest, and CI fails without one.
- Process groups and file locks make the service run on Linux and macOS only. After the service itself is killed (SIGKILL), a running worker is ended by the next start, and only on Linux.
