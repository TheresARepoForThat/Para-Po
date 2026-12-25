# Para-Po!

**Type where you're going. Find out which jeepney, bus or train to ride.**

Para-Po! is a free commuting map for the Philippines. It works on any phone or computer, with no account and no ads. It currently covers Metro Manila and nearby towns.

- **Plan a trip.** It shows the sign to look for on the windshield, where to get on, and where to say "Para po!"
- **Use any address.** Type a stop, a landmark or a full address. If the house number isn't on the map yet, you point to the spot on the street.
- **Ride along.** Watch your trip from behind the jeepney before you take it, stop by stop.
- **Tap any road** to see which routes pass there.
- **Fix the map.** Mark a route as still running or gone, or draw one that's missing.
- **Keep it on your phone.** Add it to your home screen and it opens like an app. Trips still work with no signal.

## Please read: the routes are old

Most routes come from the last full list the government published, in 2015. Some have changed or stopped since then. The app says so wherever it matters, and travel times are rough guesses without traffic. Ask the driver before you ride.

Votes and added routes are saved only on your own device for now. Sharing them with everyone is the next step.

## Run it yourself

It's plain HTML, CSS and JavaScript, with nothing to install or build. From this folder, run `python3 -m http.server`, then open http://localhost:8000. Opening `index.html` directly won't work, because browsers block it from loading the route list.

| File | What it does |
|---|---|
| `js/app.js` | Screens and buttons |
| `js/address.js` | Looks up exact addresses |
| `js/planner.js` | Works out which rides to take |
| `js/map.js` | The map, the tiny jeepneys and the ride along |
| `js/art.js` | The drawings |
| `js/store.js` | Saves votes and added routes |
| `tools/build-data.py` | Turns the 2015 government files into `data/routes.json` |

## How it was made

This started as a hand-written first project. That version is kept on the [`original` branch](https://github.com/TheresARepoForThat/Para-Po/tree/original). Everything here was then rebuilt from a blank page by AI (Claude).

## Credits and licences

- The code is free to use under the [MIT licence](LICENSE).
- Route data provided by the Department of Transportation and Communications (DOTC), from [sakayph/gtfs](https://github.com/sakayph/gtfs). It has [its own terms](data/ROUTES-LICENSE.md) and is not covered by the MIT licence. This project is not connected to or endorsed by the government.
- Address search by [Photon](https://photon.komoot.io) from komoot. It only gets what you typed when you tap Search this address.
- Street map from [OpenFreeMap](https://openfreemap.org), © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
- Backup coastline from [Natural Earth](https://www.naturalearthdata.com), public domain.
- Map engine: [MapLibre GL JS](https://maplibre.org) ([licence](vendor/maplibre-LICENSE.txt)).
