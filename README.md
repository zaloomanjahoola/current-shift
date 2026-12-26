# Current Shift, 3D prototype

**[Play it in your browser](https://zaloomanjahoola.github.io/current-shift/)**

A playable 3D prototype of a council game. Six delegates share one budget while the Atlantic
circulation weakens. The council's choices then play out, hour by hour, through one winter in the
fictional port city of Haldersund.

## Run it offline

`npm run build` writes `dist/Current Shift.html`. It is one file with everything inside: open it in
Chrome or Edge, with no internet and no install.

A five-minute walk through it:

1. **Title.** Drag the Atlantic circulation slider down and watch the current fail on the globe.
2. **Watch the tour.** About 100 seconds, hands-free. Any click on "Take over" gives you control.
3. **Take a seat.** Choose Community and "Collapse begins", then build a package. Delegates answer
   as you add and remove actions. When one refuses, offer the promise shown on their card.
4. **Winter.** Drag along the chart to move through the 14 days. Click a district for the street view.
5. **Three layers.** On the ground, on the record, in the news: the same winter, three accounts of it.
6. **Result.** The same winter, with and without what the council funded.

Keys during winter: `1` `2` `3` layers, `Space` play or pause, arrows move six hours, `Esc` leaves a street.

## What is real and what is not

| Running now | Not built |
| --- | --- |
| The v0.1 kit rules: 4 rounds, 6 seats, 10 actions, voting, crises, both futures | Generative AI delegates. These follow written rules. |
| An hourly city model: cold, demand, shortage, exposure, health, confidence | Several players, shared worlds |
| Three information layers over one winter | More cities |
| Replays of your decisions under other conditions | The city changing the world tracks |

Every number is an invented teaching value. The circulation strength is a scenario input, not a
forecast or a calculation.

## Sources and licence

Rules and roles come from the Current Shift playtest kit v0.1, which adapts exercise ideas from
*Gaming Overshoot* and *Designing Games for Overshoot* (Laybourn, Jonusas and co-authors, 2026), both
licensed [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). They were changed for this
prototype: the kit's rules now run in software, and the city, its people and the information layers
are new. No endorsement is implied. This prototype is shared for noncommercial use.

Coastlines: Natural Earth. Typeface: Schibsted Grotesk.

## Work on it

```
npm install
npm run dev        # http://localhost:5230
npm test           # rules, city and game tests
npm run balance    # how often packages pass and how games end
npm run build
```

`src/sim` holds the rules and the city model and knows nothing about the screen. `src/scene` draws the
globe and the city. `src/ui` holds the screens and the tour.
