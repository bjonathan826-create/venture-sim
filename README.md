# Founder’s Gauntlet

A ten-year small-business simulation game. Pick one of 50 hand-made businesses (36 in cities around the world, 14 in the Eastern Caribbean), or build your own with Mix & match: any industry, in one of 69 cities, with a business model and up to two twists. Make 13 decisions a year, survive 100+ random situations, and hear what four coaches think of your choices.

- `index.html`: the whole game (one file, works offline, saves progress in the browser)
- `manifest.webmanifest` and `sw.js`: let players install it on a phone or computer and play offline
- `icons/`: app icons (`icon.svg` is the source)

## Play
Open the GitHub Pages link for this repository. On a phone, use "Add to Home Screen" (iPhone: Share > Add to Home Screen; Android: menu > Install app).

## Rename the app
Change `APP_NAME` in `index.html`, the `<title>` tag, and `name`/`short_name` in `manifest.webmanifest`.

## 3D preview (prototype)

`3d.html` is a standalone real-time 3D version of the beach guesthouse, with five lighting moods, an animated year playback and a redesigned report card. Its source is in `proto3d/`: run `npm install` then `node build.js` there to rebuild `3d.html`.
