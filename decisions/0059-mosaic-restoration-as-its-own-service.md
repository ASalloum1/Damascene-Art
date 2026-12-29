# 0059. The mosaic restoration engine runs as its own local service

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `ai-services/mosaic-restore/` and how the application starts it (#412, ticket #413). Laravel's queue, private storage and customer API are ticket #414, in ADR 0060.

## Context

A customer photographs a mosaic box with a missing part, paints over the damage, and gets a picture of the box restored. The engine that does it was written by our project colleague. It finds the pattern on the lid and continues it with NumPy, OpenCV, SciPy and the CPU build of torch. It can [fit a model to visible parts of that photo](../ai-services/mosaic-restore/engine/hybrid_mosaic/auto_apf.py) during a job. It needs no pre-trained weights, key, internet connection or graphics card, and a picture costs nothing.

Three of its properties decide how it can be run:

- **It is slow and uneven.** As delivered, a picture took from 5 seconds to 5.5 minutes on the development laptop.
- **It pins its packages.** Its results were checked with NumPy 1.26.4 and OpenCV 4.11. Visual search runs on NumPy 2.1 and a CUDA build of torch.
- **It is a chain of versions.** Each step builds on the one before it, and a manifest of file hashes (`engine/ACTIVE.sha256`) says which files make one release. Changing one file can change results that were checked by eye.

Customers' photos are private, so nothing about a restoration may reach another customer or the internet.

## Decision

- **Its own service.** `ai-services/mosaic-restore/` is a FastAPI service with its own virtual environment, on port 18004. Laravel is its only caller. It takes connections from this machine only, does not start without `MOSAIC_SERVICE_API_KEY`, and answers with fixed codes, never with text for customers.
- **Submit, then ask.** `POST /restorations` answers at once with an id, and the caller asks for the result. No request stays open for the length of a restoration.
- **One picture at a time, in a process of its own.** The service starts `app/worker.py` for each picture, in its own process group. A second picture is answered `busy`; the waiting line belongs to Laravel. Past the time limit, on a cancel and when the service stops, the whole group is ended. Stopping a thread that is inside NumPy or OpenCV is not possible, and a crash there would take the service down with it.
- **Nothing stays on disk.** A job's files live in one folder under the service's `.work/`, which only this user can read, and the folder is deleted after every job, failed ones included. A start clears what a crash left behind. It is not `/tmp`, which is a small memory disk on the laptop. Finished results stay in memory for a limited time and number, so a restart forgets them and Laravel sends the picture again.
- **The engine is kept, not rewritten.** Its code is copied into `engine/` without the experiment pictures and changed only where this service needs it: damage as a separate mask, corners marked by the customer, a shorter running time, and its working copies of the photo inside the job's folder. Each change is checked against the colleague's version and gets a new manifest. The service compares the files with that manifest at startup and for every picture. A file that does not match stops restorations with `engine_mismatch`, rather than giving results nobody checked.
- **The engine decides first where the damage is.** It restores the lid and the sides of a box, and damage on several of them. So it gets the damage as it was painted. The worker's own help comes only when the engine cannot place it: the damage is cut to the sides of the box, and then to the lid. Our first version looked for the lid before the engine did, and so refused damage on the sides that the engine completes.
- **A lost middle gets a star from another box.** The engine continues what it can see, and a star in the middle is on the lid only once. The owner prefers some star there to a refusal. It goes there before the engine starts, which then repairs the rest: the engine alone sometimes filled a lost middle with something that no box has. The star is recoloured to the woods and shell of the lid, and keeps its own border. It is laid up to 45% of the lid, because it does not have to continue anything over its place. Every result is called a proposal (#412). The stars are cut from photos that may not be published, so they stay outside the repository, in a folder named by a setting. Without the folder such a picture is refused, and the service starts all the same.
- **The application runs without it.** `npm run dev` starts it with the other services. When its key or environment is missing or does not match, the launcher leaves it out with a warning and starts the rest, while `npm run doctor` still reports the problem. The other AI services are required.
- **No route in the public gateway.** `serve_all.py` starts the service but does not route to it, because that gateway can be opened to the internet for a test.

## Measured

On the development laptop, on 2026-12-26: twelve photos of real boxes and three drawn lids, with a finger-like stroke painted over an intact place and the result compared with the intact photo. One picture at a time, two threads, while the application was running, so times vary by about a third. ΔE is a colour difference: lower is better.

**The calculation keeps its 2400 steps and takes half the time.** The delivered engine repeated the same work in one picture and spent two thirds of each step in the optimiser's bookkeeping. It now remembers the repeated work and uses PyTorch's compiled Adam step. Pictures went from 113 to 52, 148 to 69, 100 to 65 and 97 to 44 seconds, and differ from the delivered ones by less than another random seed does.

**The shorter calculation that #413 asked about is not adopted.** Of ten small and large damages computed with 300 steps instead of 2400, eight came out identical, because the engine chose another candidate. The two where it shows (box 9 / box 11) got a worse border:

| Steps | Colour ΔE | Border ΔE | Calculation, s |
| --- | --- | --- | --- |
| 2400, as delivered | 15.4 / 16.7 | 13.8 / 14.9 | 37 / 44 |
| 2400, compiled step (adopted) | 15.5 / 16.9 | 13.9 / 14.9 | 23 / 21 |
| 2400, two other seeds | 15.5 to 15.7 / 16.0 to 16.1 | 13.3 / 14.1 to 14.4 | 16 to 37 / 17 to 39 |
| 1200 | 16.4 / 15.8 | 14.7 / 14.5 | 16 / 20 |
| 300 | 15.7 / 16.8 | 16.0 / 17.3 | 5 / 8 |

**Marked corners.** With small damage 9 of 12 boxes finish without corners and all 12 with them. The three octagonal boxes that the engine had refused are the difference.

**The damage grows by 4 px** on a photo of 1120 px and by 6 px at 1600 px. A stroke traced on a phone-sized preview leaves up to 1241 damaged pixels uncovered at 2 px, and at most 8 at 4 px. The engine can miss a pattern at one width and find it at another, so two other widths are tried when the first finds nothing or leaves a hole. A hole that would show is never returned as a finished picture.

**The photo is at most 1600 px on its longest side.** Of ten pairs that finished at both 1120 and 1600 px, the larger had the better border in all ten and the better colour in nine. It costs time, and two of fourteen pictures, both with large damage, finish at 1120 px and are refused at 1600 px.

| Damage, share of the lid | Finished at 1120 px | Finished at 1600 px |
| --- | --- | --- |
| 1 to 4% | 12 of 12 | 4 of 4 |
| about 10% | 6 of 6 | 3 of 4 |
| about 20% | 4 of 6 | 2 of 3 |
| 24 to 28% | 2 of 5 | 1 of 3 |

**A picture refused at 1600 px is tried again at 1120 px**, when the engine found nothing to continue the pattern with or left a hole. The restored part is then a little less sharp, and the rest of the photo stays at its full size. Of four refused pictures it saved one (a tenth of the lid, over the rim) and could not save three of 20% and more with any width. It uses the first and the narrowest width, because one of the colleague's own cases, with damage on three faces, finishes only with the narrowest. That adds up to about two minutes to a refusal.

So the engine is dependable up to about a tenth of the lid and unsure from a fifth on. Its own limit of 40% is measured after it trims the rim and comes to 31 to 34% of the lid as the customer sees it. Only a lost middle that gets a star may be larger.

**Time at 1600 px:** typically 75 seconds, from 48 to 267, and up to 323 when the last try at 1120 px is needed. Asking for the corners takes 4 to 10. A further width starts only within the first 240 seconds, and at 1120 px within 360, so a picture ends inside the limit of 600.

**Memory of one worker at its peak:** 0.2 GB for a small photo that needs no calculation, 1.2 GB at 1600 px with small damage (the CPU build of torch the service installs). Three tries on a large damage reached 1.8 GB with the CUDA build.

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
