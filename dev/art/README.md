# Artwork

Every picture in the apps is rendered here: each file in `scenes/` describes one scene, and
`render.swift` is a small Metal path tracer that draws it. Needs a Mac, plus Python with numpy and Pillow.

- `./all.sh` renders whatever is missing from `fin/` (about an hour for everything), then exports it.
- To redo one picture, delete it from `fin/` and run `./all.sh` again.
- `export.py` writes `web/art/` and the iOS asset catalog. If the cars change shape, copy
  `layout.swift` into `CarLayout` in `RidePool/CarView.swift`.
- To add a picture for a new kind of event, also add it to `ART_BY_NAME` or `ART_BY_KIND` in `art.js`
  and to `EventArt` in `RidePool/Models.swift`.
