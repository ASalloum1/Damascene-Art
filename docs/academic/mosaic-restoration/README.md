# Mosaic restoration on a box lid (#412)

A customer photographs a damaged box and marks the missing inlay. The shop tries to show how the box might look after repair. This page describes the work that led to the method in the shop and four tests of it on 2026-12-29. It is written for the graduation report. Rights to the photos have not been checked, so none are reproduced here.

## The question

**Can we continue the pattern across the break, and where on the lid does that work?** A narrow strip of dark wood should meet the strip on the other side. The points of a star should line up with the surviving points. The right colour alone can hide a break in both.

We asked two questions of each test. How often did the customer get a picture? When there was a picture, how closely did it follow the intact lid? The distinction matters most at the centre, where the only copy of a star may be gone.

## The photos

**Over 2,000 photos collected, 504 kept, 415 used.** The collection included our own photos and photos found online. The original catalogue kept 85 historical entries and excluded 4 photos that did not focus on the surface of interest. That left 415 in the research split. Known duplicates and views of the same box were grouped before splitting.

| Original split | Photos | Use |
| --- | ---: | --- |
| Training | 332 | For the later model trials, 288 photos in 243 groups for fitting, 41 in 32 groups for development and 3 of the demonstration box held aside |
| Validation | 42 | Separate from the development photos above |
| Test | 41 | Originally reserved for testing |

These are catalogue counts. The figure of 419 includes the 4 exclusions. A later inventory held 418 images after one damaged demonstration photo was set aside, and a later archive contained 405 of those. The split describes the original collection.

The later generative trials kept the original test photos out of fitting and model selection. Subsequent geometric experiments used **at least 18 of the 41**. A comparison on 15 of them gave 5 complete, 6 partial and 4 stopped on each of two paths. Three further test photos appeared in a later check, one partial and two with unknown damage area. There is no record of an independent final evaluation on all 41.

## What we tried before the geometric method

We first studied LaMa, its larger version Big-LaMa, and SDXL. Inpainting means filling a marked part of a picture from its surroundings. We could hide part of an intact lid, fill it, then put the result beside the original.

**LaMa.** The work on Fourier convolutions and large masks (*Resolution-robust large mask inpainting with Fourier convolutions*, WACV 2022) suggested a way to use repetitions far apart in the picture. On the demonstration photo the ready-made Big-LaMa filled the gap but blurred the divisions of the star and lost the joins (E00). This one example gives no size limit for damage.

In E01 we trained the output layers on the 288 fitting photos and checked the 41 development photos by group. Mean absolute pixel error (MAE) fell, but the perceptual distance (LPIPS) rose and the edges matched less well (edge F1). We stopped after the second pass and left these weights out of the service.

| Big-LaMa, E01 | MAE, lower is better | LPIPS, lower is better | Edge F1, higher is better |
| --- | ---: | ---: | ---: |
| Before training | 39.15 | 0.3215 | 0.9395 |
| After one pass | 37.19 | 0.3328 | 0.9099 |
| After two passes | 36.65 | 0.3434 | 0.8894 |

Earlier Big-LaMa pilots used 120 masks on 40 validation photos. Freezing the batch normalisation statistics helped training, and adding perceptual and edge losses recovered some detail. Even the fourth pilot had lower MAE (29.16972 against 31.714) and worse edge F1 (0.8220 against 0.8705) than the original on that set.

**SDXL.** We tried the inpainting version of the latent diffusion model described in *SDXL* (ICLR 2024). On the same demonstration box it drew more recognisable lines and triangles, but joined them wrongly. Giving it the visible edges through ControlNet made little clear difference (E02). Changing the resolution, drawing a second time and cropping more closely sometimes helped a strip. The gain did not carry over to the star and triangles (E03, E09, E12 mini).

- In E12b the original SDXL saw 8 development boxes, with two square masks (64 and 128 pixels to a side) and two random seeds per box and size. An internal reviewer who could see the original found major errors in **32 of 32** pictures. These were repeated views of 8 boxes judged with the answer in sight.
- We also trained small sets of extra weights (LoRA). At 10 steps (E10-10), then 50, 100 and 200 steps in the wider trial (E10-200), the lines of the star still failed to meet on the single development example used for this check.

**Symmetry.** The team had found the principle in its own search before building the geometric method. The original source has been lost. A similar study, *Symmetry-structured neural completion of Islamic geometric patterns from sparse control geometry* (2026, arXiv:2607.02573), applies a symmetry rule to computer-generated patterns. Our starting point is a photograph, where perspective, reflections and small differences in the inlay can hide a repetition.

An earlier geometric benchmark (version 2.9) used 5 boxes with a central patch, an offset patch and a patch with bars on each. Of 15 cases, 8 were complete, 2 partial and 5 stopped. Of the 8 complete, 3 were rated good or very good, 2 qualified and 3 weak. One complete picture joined none of the 7 lines at the boundary. The boxes, masks and version differ from the four tests below, so these counts cannot measure improvement between releases.

## How the shop makes a proposal

1. The [local worker](../../../ai-services/mosaic-restore/app/worker.py) takes the photo and a separate mask of the damage. It can use the corners of the lid marked by the customer. It widens the mask a little to cover damage missed while drawing on a small screen.
2. The engine allows for perspective and looks for turns that bring intact parts of the pattern into agreement. The border and the middle can repeat at different angles. It [aligns the matching parts](../../../ai-services/mosaic-restore/engine/hybrid_mosaic/auto_rotation.py) over the gap and checks the joins.
3. Where enough of the pattern repeats, the engine can also [fit a small model](../../../ai-services/mosaic-restore/engine/hybrid_mosaic/auto_apf.py) to the visible colours of this photo, keeping some visible patches aside to check the prediction. It needs no pre-trained weights. A fit can run without its proposal being chosen.
4. A lost centre is a special case. When a suitable star is available, the worker can lay a star from the library first, recolour it to suit the lid and let the engine finish the rest. The worker can close small remaining gaps. It refuses a picture if a deep hole remains.

The customer sees a **proposed restoration**. A borrowed star suggests a design where the original is unknown. A customer can send a separate **restoration request** to the shop even if no picture came back. The shop handles it as a custom order ([ADR 0059](../../../decisions/0059-mosaic-restoration-as-its-own-service.md), [ADR 0061](../../../decisions/0061-a-restoration-request-is-a-marked-custom-order.md)).

## How the four tests were counted

Each test had a written rule before its first job. All used the shop's worker, version `2.21-rc` at `814423d7b`, on a laptop. We supplied the corners, drew damage on intact photos to look like exposed wood and kept the originals for comparison. Size is the share of the visible lid inside the mark. Each case had one job, including any further attempts the worker makes within that job. Every refusal stayed in the denominator.

**Completed** means the worker returned `ready` with a full-size PNG that passed validation. A closed gap and a borrowed star both count. Only returned pictures could be rated. The table separates the three labels the worker gave the returns.

| Test | Completed / all | Marked complete | Small gaps closed | Library star | Refused |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1. Strokes, no library | 68 / 96 | 56 | 12 | 0 | 28 |
| 2. Strokes, library available and corners trimmed | 84 / 96 | 54 | 9 | 21 | 12 |
| 3. Breaks from the rim, mixed views | 74 / 108 | 37 | 30 | 7 | 34 |
| 4. Breaks from the rim, phone photos from above | 89 / 108 | 55 | 32 | 2 | 19 |

**Ratings** in the next two tables are **good / acceptable / weak**. Good means the pattern continues naturally at normal size. Acceptable means a small fault shows on close inspection. Weak means a wrong pattern or an obvious join. For the human ratings, the damaged, proposed and intact pictures appeared side by side in random case order, without the location and size labels or any earlier score.

### Tests 1 and 2. Does the edge do better than the centre?

We reused all 12 intact box photos from the development trials of 2026-12-26. On each lid we drew a finger-like stroke at 5% and 10% in four places. The side is halfway to an edge, the edge near its midpoint. The edge and corner were drawn at random with a fixed seed per box. The strokes could cross the rim.

**Test 1** ran without borrowed stars because a texture was missing from the local library. **Test 2** used the working library and clipped only the part of a corner stroke farther outside the lid than 2% of the photo's longer side. Every marked pixel on the lid stayed. The total difference cannot be assigned to either change alone. The program launching the jobs stopped during both runs. The original responses of the workers still running (6 in test 1 and 12 in test 2) passed validation and were kept.

| Stroke | Test 1 returned | Test 1 AI | Test 2 returned | Test 2 stars | Test 2 AI | Test 2 owner |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Centre 5% | 8/12 | 0/1/7 | 10/12 | 8 | 0/1/9 | 5/1/4 |
| Centre 10% | 5/12 | 0/0/5 | 12/12 | 12 | 0/0/12 | 0/3/9 |
| Side 5% | 11/12 | 4/4/3 | 11/12 | 0 | 1/4/6 | 7/1/3 |
| Side 10% | 10/12 | 8/1/1 | 10/12 | 1 | 4/3/3 | 6/2/2 |
| Edge 5% | 10/12 | 2/4/4 | 10/12 | 0 | 2/2/6 | 6/3/1 |
| Edge 10% | 11/12 | 4/4/3 | 11/12 | 0 | 0/6/5 | 7/3/1 |
| Corner 5% | 8/12 | 0/3/5 | 10/12 | 0 | 1/2/7 | 4/6/0 |
| Corner 10% | 5/12 | 1/2/2 | 10/12 | 0 | 0/5/5 | 7/3/0 |
| **All** | **68/96** | **19/19/30** | **84/96** | **21** | **8/23/53** | **42/22/20** |

In test 1 the edge finished 21/24 and the centre 13/24. Counting both sizes together per box, the edge won on 5 boxes and tied on 7 (two-sided exact paired swap, p = 0.0625). In test 2 the edge finished 21/24 and the centre 22/24, with 1 win, 2 losses and 9 ties (p = 1.00). An exploratory permutation of all four places within each box gave p = 0.0197 and 0.977 respectively. Neither test establishes an advantage for the edge over the centre in completion.

The AI reviewer in test 1 used outlines, colour differences and image feature maps. Its 38 good or acceptable ratings out of 68 are provisional. In test 2 an AI reviewer saw full-colour crops and rated **31 of 84** good or acceptable. The project owner, judging separately, gave **64 of 84** (64 of all 96). The two assessments differ most clearly on borrowed stars. The AI reviewer rated all 21 weak, the owner 14 weak and 7 good or acceptable. Of the other 63 pictures the owner accepted 57.

In test 2, 20 of the 22 returned centres used a library star. The owner rated 9 of 22 centres good or acceptable, against 19 of 21 edges, 16 of 21 sides and 20 of 20 corners. Returning a picture of the centre was much easier than keeping its pattern.

### Tests 3 and 4. What if the loss starts at the rim?

The owner pointed out that veneer can break away from a corner or edge and tear inward. In **test 3** we kept the same 12 photos and replaced the strokes with connected, jagged breaks, broad at the rim and tapering inward. The owner approved the shapes before the run. Each lid had four sizes at a corner, four at an edge and one more break from the edge into part of the central ornament. The last break varied with the design. On two lids it reached one of a pair of stars and on two others a geometric centre in place of a star. A fixed-size break kept its group even if it reached the star.

After test 3 we noticed that the 3 boxes photographed from above had returned 25/27 pictures, against 49/81 on the other 9. That observation prompted **test 4**. We fixed a selection rule before inspecting a series of 81 phone photos. We took the first qualifying view of each of 12 distinct boxes in file order. The entire intact, inlaid lid had to show, with 4 or 8 corners. The longer of each pair of opposite edges could be at most 1.10 times the shorter. Clearly oblique views were excluded even if they passed that check. We used the shop's photo preparation, kept the light and reflections, and repeated the nine breaks with the same generator and seeds.

| Break | Test 3 returned | Stars | Test 3 owner | Test 4 returned | Stars | Test 4 joint rating |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Corner 5% | 10/12 | 0 | 7/2/1 | 12/12 | 0 | 10/2/0 |
| Corner 10% | 9/12 | 0 | 6/2/1 | 12/12 | 0 | 12/0/0 |
| Corner 20% | 8/12 | 0 | 6/2/0 | 12/12 | 0 | 11/1/0 |
| Corner 30% | 4/12 | 0 | 4/0/0 | 7/12 | 0 | 6/1/0 |
| Edge 5% | 9/12 | 0 | 5/2/2 | 12/12 | 0 | 12/0/0 |
| Edge 10% | 7/12 | 0 | 5/2/0 | 12/12 | 0 | 10/2/0 |
| Edge 20% | 7/12 | 0 | 5/2/0 | 12/12 | 0 | 12/0/0 |
| Edge 30% | 8/12 | 4 | 4/2/2 | 5/12 | 1 | 4/1/0 |
| Edge into ornament | 12/12 | 3 | 5/4/3 | 5/12 | 1 | 4/1/0 |
| **All** | **74/108** | **7** | **47/18/9** | **89/108** | **2** | **81/8/0** |

**Test 3.** At the four fixed sizes, corners and edges together returned 19, 16, 15 and 12 of 24. Half the 8 returns at the 30% edge used a library star. The owner alone rated 65 of 74 pictures good or acceptable, or **65 of all 108**.

**Test 4.** Every corner and edge through 20% returned a picture (72/72), then 12/24 at 30%. Breaks aimed at the ornament covered only 11.48% to 16.20% of the lid, yet just 5/12 returned a picture. In test 3 the corresponding range was 10.94% to 21.05% and all 12 returned pictures.

Two people, one from the team and one from outside the project, discussed **every picture** in test 4 and gave one joint rating. Neither was an expert. They rated 81 good, 8 acceptable and 0 weak, covering **89 of all 108** cases. There are no independent scores from which to measure agreement. The other 19 cases had no picture to judge.

## Why pictures were refused

| Reason | Test 1 | Test 2 | Test 3 | Test 4 |
| --- | ---: | ---: | ---: | ---: |
| Most of the widened mark outside the lid | 10 | 0 | 0 | 0 |
| No matching pattern | 6 | 7 | 12 | 0 |
| Gap too deep, photo classified as unsuitable | 5 | 4 | 6 | 0 |
| Gap too deep, damage classified as too large | 7 | 1 | 10 | 8 |
| Over the area limit | 0 | 0 | 6 | 11 |
| **All refusals** | **28** | **12** | **34** | **19** |

All the outside marks were corner strokes. A single box accounted for all the missing matches in tests 1 and 2 and 8 of 12 in test 3. The worker measures area after widening the mark and trimming the rim. Its ordinary limit of 40% of the inner surface came to about 31% to 34% of the visible lid in the development trials. A library star can allow a larger loss. In test 4 all 11 area refusals were at 30%. One more 30% break and 7 breaks aimed at the ornament left deep gaps. No case timed out in the four tests.

## How close were the pictures to the original?

For each return we compared both the proposal and a simple fill from neighbouring pixels (Telea inpainting, radius 5 pixels) with the intact photo inside the original mark on the lid. Lower mean colour difference (ΔE) and higher greyscale structural similarity (SSIM) are better. The table gives medians of the saved per-picture scores, followed by the number of pictures on which the proposal beat the fill.

| Test | ΔE proposal / fill | Lower ΔE | SSIM proposal / fill | Higher SSIM |
| --- | ---: | ---: | ---: | ---: |
| 1 | 21.78 / 26.275 | 49/68 | 0.3315 / 0.1175 | 61/68 |
| 2 | 22.52 / 26.275 | 59/84 | 0.310 / 0.117 | 73/84 |
| 3 | 24.06 / 30.725 | 58/74 | 0.2345 / 0.126 | 51/74 |
| 4 | 23.42 / 30.66 | 79/89 | 0.210 / 0.191 | 60/89 |

In test 1 at the 10% centre, the plain fill had less colour error (24.97 against 26.42). The same was true for the 21 library stars in test 2 (25.77 against 26.44). On the other 63 returns in test 2 the proposal won on colour in 50 and structure in 56, but only 2 centres remained. A high score can still hide a line ending in the wrong place. The scores also miss changes just outside the original mark. In tests 3 and 4, changes reached 10.44 and 11.4 pixels past it respectively, within the widened working area. All 7 star returns in test 3 and both in test 4 changed pixels beyond the lid, up to 5 and 6 pixels respectively.

## What the numbers do not show

- **The boxes were familiar.** All 12 photos in tests 1 to 3 had already been used in development. Of the 12 original source files, 7 matched Big-LaMa fitting photos byte for byte, 2 had no match in the fitting and development records and 3 were unavailable at their recorded locations.
- **Test 4 also overlaps development.** Four photos had been used for star selection and colour work, one of them to try the selection threshold. A side view of another box had appeared in earlier engine development. Six exact photos had been in Big-LaMa fitting and two in development. These counts can overlap. The shop loads none of those weights.
- **The full star library stayed in test 4.** Seven photos had supplied stars directly and 3 more boxes were represented by other views. Both stars actually returned came from other boxes in the test. The one same-box candidate was refused. Removing returns that used their own box's star therefore leaves **89/108**. This check cannot undo earlier tuning.
- **The unit is a break on a photo.** Nine breaks on one lid share the same pattern and light. The fourth test changed the boxes and the views together, so it cannot tell how much the camera angle helped. The shapes and sizes were chosen for testing. Their frequency on real boxes is unknown.
- **These were local worker tests.** They used supplied corners, simulated damage and up to six workers at once, outside the shop's queue. They cannot tell how often a customer gets a convincing picture, how long the customer waits or how the physical repair will look.

## What to try next

Reserve new boxes before choosing any settings and keep every view of them out of the star library. Photograph each box from above and at an angle under the same light. Repeat the same breaks on both views, and try real breaks marked by customers as well. Keep refusals in the count. Ask independent reviewers, including craftspeople, to score the joins, the wood and the centre separately without knowing the method. For a unique centre, test whether a second photo showing the original star helps more than borrowing one.
