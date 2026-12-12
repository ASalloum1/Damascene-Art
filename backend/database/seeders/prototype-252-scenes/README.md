# Prototype #252 stand-in scenes

PROTOTYPE ONLY (#252 round 6). Drawn stand-ins for generated scenes, one per placeholder in
`../catalog-images/`: the product shape cut from its tile and set on a table before a wall
niche. `make_scenes.py` made them (Python with Pillow):

    python3 -I make_scenes.py ../catalog-images .

The prototype stack uses them only when `PROTOTYPE_252_SEED=1`: `Prototype252Seeder` saves
them as customer1's previous generations, and the scene stand-in in
`frontend/customer-guest/scripts/e2e-stack.js` answers a generation with the scene of the
catalog photo it was sent (the lantern scene for any other photo). The regular E2E suite
keeps `tests/fixtures/scene-result.jpg`. No scene service or model made these images.
Remove the folder with the prototype.
