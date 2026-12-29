# Damascene Art — Mosaic Restoration Service

FastAPI service around the engine that proposes a repair for a photographed mosaic box. The worker widens the customer's mark a little to cover missed damage. It can therefore change pixels just outside the mark, even beyond the rim when it lays a star. The [four tests on box lids](../../docs/academic/mosaic-restoration/README.md) measured how often the worker returned a picture and how closely it followed the original.

This is the Python upstream service. Laravel is its only caller. Do not call it from the browser.

The engine needs no model file, API key, internet connection or graphics card, and a picture costs nothing. [ADR 0059](../../decisions/0059-mosaic-restoration-as-its-own-service.md) says why it is its own service.

## Prerequisites

- Python 3.12 on Linux or macOS (the service uses process groups and file locks that Windows does not have)
- About 1.3 GB of disk for the virtual environment, with the CPU build of torch

## Setup

```bash
cd ai-services/mosaic-restore
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

Then put the key shared with Laravel, `MOSAIC_SERVICE_API_KEY`, in `~/.config/damascene-art/ai-secrets.env` and run `npm run secrets:sync` at the repository root. It copies the key into this service's `.env` (created from `.env.example` when missing) and into `backend/.env`. To set it by hand instead, copy `.env.example` to `.env` and write the same key in both files.

The service does not start when the key is missing or empty, or when the engine's files do not match their manifest.

## Run locally

`npm run dev` at the repository root starts it with the rest of the application, and `npm run dev -- --no-ai` leaves it out. When its key or `.venv` is missing or does not match, `npm run dev` leaves it out with a warning and starts everything else, and `npm run doctor` names the problem.

Alone:

```bash
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 18004
```

`ai-services/start-ai-services.sh` starts it too. The gateway has no route to it, because the pictures are private and that gateway can be opened to the internet.

## Verify

```bash
curl http://127.0.0.1:18004/health
# {"status":"ok","version":"...","build":"...","busy":false}
```

`version` and `build` name the engine's release. `503` with `engine_mismatch` means a file under `engine/` no longer matches the manifest.

## Endpoints

| Method | Path | Auth (X-API-Key) | Purpose |
|--------|------|------------------|---------|
| GET | /health | no | Liveness, engine release, and whether a picture is being restored |
| POST | /restorations | yes | Start one restoration: `202` with its `id` |
| GET | /restorations/{id} | yes | `running`, or `done` with the code and the facts |
| GET | /restorations/{id}/image | yes | The restored PNG, only when the code is `ready` |
| DELETE | /restorations/{id} | yes | Stop it if it is running, free the engine and forget the result: always `204` |

Every route also refuses a caller or a `Host` header that is not this machine (`403`).

`POST /restorations` is a multipart form:

| Field | Content |
|---|---|
| `image` | The photo, JPEG or PNG: upright (no EXIF rotation), opaque, one picture |
| `mask` | A PNG of exactly the photo's size. Pixels of 128 or brighter are the damage |
| `corners` | Optional. The lid's corners as JSON, `[[x, y], ...]`, 4 or 8 points in the photo's pixels, from any corner and in either direction. The engine uses them instead of searching for the lid |

The mask is a separate file on purpose: damage is never recognised by a colour in the photo.

```bash
curl -H "X-API-Key: $KEY" -F image=@box.jpg -F mask=@damage.png http://127.0.0.1:18004/restorations
# {"id":"3f0c...","status":"running"}
curl -H "X-API-Key: $KEY" http://127.0.0.1:18004/restorations/3f0c...
```

## Codes

The answers carry codes only. The text a customer reads is the site's, in their language.

| Code | Meaning |
|---|---|
| `ready` | The restored picture is there |
| `corners_not_found` | The engine could not place the damage on the box, and no usable lid was found. Send the same picture again with its corners. Never answered when corners were sent |
| `damage_too_large` | Too much of the lid is missing: above the engine's limit, about a third of the lid (45% when its middle is gone and gets a star), or a larger damage in which a hole was left. Another photo would not help |
| `image_unsuitable` | This photo cannot be restored: ask for another one. Also when the damage lies mostly beside a lid that was found, on a side that the engine could not read |
| `busy` | Another picture is being restored (`409`). Try again later |
| `error` | A fault on our side, in the service or in the request Laravel built, such as a photo above the service's limits. Not the customer's photo |

`damage_share` is the damage's share of the lid, from 0 to 1, seen from above and after the damage was widened. It comes with every answer in which the damage is on one face, refusals included, else it is `null`: damage on several faces of the box has no single share. When the photo shows only a side of the box, it is the share of that side. The engine refuses from 0.31 to 0.34, depending on the box; a lost middle gets a star up to 0.45.

`detail` gives the exact reason (`timeout`, `mask_size`, `no_match`, ...). It is for logs, not for people.

## Who decides where the damage is

The engine does. It restores the lid and the sides of a box, and damage on several of them, so it gets the damage first, as it was painted. Only when it cannot place it (`geometry`) does the worker help: it cuts the damage to the sides of the box that it can tell apart, because a few pixels over the outline are enough to make the engine refuse, and then to the lid, found or marked by its corners. Marked corners name the lid, so then the damage is cut to it at once.

## A lost middle

The engine continues the pattern that it can see. The star in the middle of a lid is there only once, so when it is gone the engine leaves it open, or fills it with something that no box has.

With a folder of stars from other boxes, the worker therefore looks at a lost middle first (`engine/middle.py`):

1. Most lids are the same on the left and on the right, and square ones after a quarter turn too. So the lid's own other sides fill what they can (`engine/repeats.py`).
2. What is lost on every side gets one whole star with its own border: a star of the lid's own design, when what is left of it shows that, else the one that suits the hole best (`engine/stars.py`).
3. The star comes in the woods and the shell of this lid: each of its materials is replaced by one that the lid has (`engine/colours.py`).
4. The engine does the other damage, on a lid that has its middle again. When it refuses that, the picture is refused.

A middle that is lost less than 5% of the lid's shorter side deep is the engine's first, and gets a star only when the engine finds nothing to copy. `detail` is `star` for each picture with a star, and `coverage` the share of the damage that came from the box itself. The star is a proposal, not the one this box had.

The pictures are cut from photos that may not be published, so they are not in the repository. Put the folder's path in `MOSAIC_ORNAMENTS_DIR` in `.env`. It holds `wood.png`, a piece of plain wood for what a star leaves open, square PNGs with the star in the middle, and an `index.json`, a list with these fields for each star:

| Field | Meaning |
|---|---|
| `file`, `sha` | The picture's name, and its SHA-256 |
| `outline` | The corners of the star's border in the picture, `[x, y]` each |
| `fold` | How often the star looks the same in one turn: 4, 6, 8 or 12 |
| `points` | How often the pattern round it repeats in one turn: 8 or 12 |

One picture can be in the list twice, with a smaller border for the rosette in its middle. When the folder is not set, missing or changed, the service says so in one line at its start and works without it. The engine has a way of its own to borrow a middle for some long lids. It lays it in the other box's colours, so the worker does not give it the folder.

## One picture at a time

Each picture runs in its own process, `app/worker.py`, so the service keeps answering, and a restoration can be stopped at any moment. The worker and everything it started are ended after `MOSAIC_TIME_LIMIT_SECONDS`, on `DELETE`, and when the service stops.

A job's files live in one folder under `.work/`, readable only by the user who runs the service. The folder is deleted when the job ends, however it ends, and a start clears what a crash left behind. Finished results stay in memory for `MOSAIC_RESULT_SECONDS`, `MOSAIC_MAX_RESULTS` of them at most. A restart forgets them, and `GET` then answers `404` with `unknown`.

Every setting, with its default, is in [`app/config.py`](app/config.py).

## Files

| Path | What it holds |
|---|---|
| `app/main.py` | The HTTP API: key check, routes, codes |
| `app/uploads.py` | Checks of the photo, mask and corners before the engine starts |
| `app/restorer.py` | The one running job: its folder, process, time limit and result |
| `app/worker.py` | One restoration, run as a separate process |
| `engine/` | The engine, and `ACTIVE.sha256`, the manifest of its release |
| `requirements-api.txt` | What the API needs without the engine |

## The engine

`engine/` is our project colleague's code, with the few changes this service needs. Only `lid.py`, `middle.py`, `repeats.py`, `stars.py` and `colours.py` are this service's own. Its results were checked by eye, picture by picture, so do not reformat, rename or tidy anything there. `ACTIVE.sha256` lists the hash of every file except its tests, and the service compares them at startup and for every picture. A deliberate change needs the engine's own tests again and a new manifest ([Tests](#tests)).

Do not add photos or restored pictures to the repository.

## Tests

The API tests use a fake worker, so they need neither torch nor OpenCV. CI runs them in the "AI services" job, with a check of the engine's manifest.

```bash
.venv/bin/python -m pip install -r requirements-test.txt
.venv/bin/python -m pytest -q
```

They prove how the service behaves, not that a restoration looks right. The engine's own tests lie beside its code and run on the laptop, not in CI, because they need torch and OpenCV. One of them restores a drawn lid with the real engine:

```bash
cd engine
../.venv/bin/python -B -m unittest $(find . -name 'test_*.py' | sed 's|^\./||; s|/|.|g; s|\.py$||')
```

A deliberate change to the engine needs a new manifest too: `../.venv/bin/python -B manifest.py`.
