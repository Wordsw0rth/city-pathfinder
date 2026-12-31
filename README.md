# City pathfinder

Watch twelve pathfinding algorithms search the real streets of sixteen cities.

**[Open it](https://wordsw0rth.github.io/city-pathfinder/)**

![Dijkstra and A* racing across London](race.gif)

The search waits until you press Play. On your first visit, a small window explains the page, and its **Start** button does the same. Your browser remembers that you closed it, and **Info** opens it again.

Pick a city and an algorithm, then drag the ring (start) and the diamond (goal) anywhere on the map. The search spreads out in the algorithm's colour, and when it finds the goal, the route lights up and keeps pulsing from start to goal.

A change, such as a new goal or another algorithm, clears the map until you press Play again. Switch on **Auto-run** beside Play, and the search starts, and starts anew after every change. Switching it off lets a running search go on. Your browser remembers which one you chose.

The big number at the top left counts the junctions explored. Under it stand the length of the route and the junctions taken (those along the route), and the queue while a search runs. **Performance** has the rest: the time the search took, the longest its queue got, and its efficiency, where 100% would be exploring nothing but the shortest route. Point at it to see them, or click it to keep them there. On a phone, tap it, and tap anywhere else to close it.

While a search runs, the controls step aside and a thin line at the bottom shows how far it is. Move the mouse, tap the map or press a key to bring them back.

## What you can do

- **Race** splits the screen and runs two algorithms on the same trip at the same pace.
- **Hills** tips the map and raises the search into a hill: the earlier a street was explored, the higher it stands. See [below](#hills).
- **Step** explores one junction per press. Hold it to keep going, or use the left and right arrow keys.
- **Speed** goes from 1/16 to 8 times. A click on the number beside it goes back to normal.
- **Close roads** turns the pointer into a brush: click or drag over roads and intersections to close them. You can do it in the middle of a search: it carries on if it hasn't reached those roads yet. If it has, it waits until you press Play, then starts over and finds a way around. With **Auto-run** on, switching **Close roads** off starts it too. If there is none, it says so. The brush also reopens closed roads, and **Reset roads** reopens them all.
- **Repairs:** Lifelong A* and D* Lite don't start over when a road closes. They keep what they explored and fix only what changed. Race D* Lite against A* and close a road on the route to see it. A road that closes near where their search began can still cost as much as starting over.
- **Fastest** counts driving time instead of distance. It is off until you switch it on, and is described [below](#driving-time-and-traffic).
- **Sound** plays quiet notes that build up as the search gets closer to the goal.
- **Copy link** keeps the city, both ends, the algorithms, any closed roads, and the driving time and traffic settings.
- **Random** picks a new trip. The bar beside Play goes back and forth through the search. With **Auto-run** on, the search plays on from where you let go.
- **Space** plays and pauses, whichever button you clicked last.
- The small *i* beside an algorithm says in a few words how it works. In a race, both can stay open.
- Drag the map to move it, and scroll or pinch to zoom.

## Hills

The start is the top of the hill, and the slope shows how the search spread. Dijkstra makes an even cone, A* a ridge that points at the goal, and a two-way search two hills that meet.

To look around, hold the right mouse button, or **Ctrl**, and drag. Up and down tilts the view, and sideways spins it. On a phone, slide two fingers up or down together to tilt, and twist them to spin. Once you have, a compass shows up in the corner. Its red end points north, and a click on it turns the view back.

The height only shows when a street was explored. It is not the real height of the city.

## Driving time and traffic

Switch on **Fastest** and every algorithm looks for the route that takes the least time to drive. When the search is done, a thin grey line shows the shortest route too, and the numbers at the top left give the time and length of both. The shortest one often saves kilometres and costs minutes.

**Traffic** then adds traffic, which slows down main roads most and side streets least. There are two kinds:

- **Steady** is the same everywhere in the city, and the slider sets how much, from quiet to jammed.
- **By the hour** follows a day. The slider sets the time: the rush hours around 8 and 17 are the worst, and the night is empty. The jams sit around the centre and at random main junctions, others in the morning than in the evening. **New day** moves them.

**Traffic indication** colours the streets by how jammed they are, from green to red. It is off by default, so the search stands out against the grey map. While it is on, closed roads are violet instead of red.

**Traffic indication** never clears or starts a search. The others do what any change does: without **Auto-run**, the new search waits for Play.

What is real and what isn't:

- The traffic is made up. It is not measured, and says nothing about real jams in these cities.
- The speeds are the speed limits in the map data where there are any. That covers nearly all streets in some cities and hardly any in others: Amsterdam 99%, London 96%, Stockholm 93%, Paris 86%, Barcelona 81%, Sydney 62%, New York 50%, São Paulo 40%, San Francisco 33%, Tokyo 31%, Istanbul 16%, Mumbai 6%, St. Petersburg 4% and Cairo 3% of the street length.
- A street without a limit gets the usual one for its kind of road in the same city, or a guess (from 80 km/h on motorways to 15 on shared streets) if too few are known.
- Driving at the limit all the way, without traffic lights or turns that take time, is faster than a real drive.
- Venice and Fez have no **Fastest**, because there the search walks.

## The cities

Amsterdam, Barcelona, Cairo, Fez, Istanbul, London, Mumbai, New York, Paris, San Francisco, São Paulo, St. Petersburg, Stockholm, Sydney, Tokyo and Venice. In Venice and Fez the search walks, over alleys, steps and bridges, because the old towns have hardly any roads for cars.

## The algorithms

| Algorithm | Best route? | What it does |
| --- | --- | --- |
| Dijkstra | Yes | Spreads evenly in every direction, always taking the closest junction next. |
| A* | Yes | Dijkstra that leans towards the goal, using the straight-line distance left. |
| A* with landmarks | Yes | Measures the city from eight far corners first, which gives a much sharper guess than a straight line. |
| Lifelong A* | Yes | Lifelong Planning A*. Remembers its work: when a road closes or opens, it only repairs the part that changed. |
| D* Lite | Yes | The same from the goal backwards, made for robots that find a road closed on their way. Here the start stays put, so it shows the repair but not the moving robot. |
| Two-way Dijkstra | Yes | Searches from both ends and stops once no shorter meeting point is possible. |
| Two-way A* | Yes | Both ends search and lean towards each other, with a shared guess so the result stays exact. |
| Weighted A* | Nearly | Trusts its guess 1.6 times too much. Far fewer junctions, a slightly longer route. |
| Greedy best-first | No | Runs straight at the goal and ignores the distance behind it. |
| Breadth-first | No | Finds the route with the fewest junctions, not the fewest metres. |
| Depth-first | No | Follows one street until it is stuck. It gets there, by a terrible route. |
| Bellman-Ford | Yes | The queue version. Corrects the whole city until nothing changes, and never stops early. |

## The numbers

What stands at the top left, and what **Performance** adds:

- the length of the route, and how it compares with the true shortest one
- the time the search took in your browser, the best of up to five runs
- the peak size of its queue, which stands for the memory it needs
- junctions on the route
- efficiency: junctions on the shortest route, as a share of the junctions explored (100% would be exploring nothing but the route)
- junctions explored to find the route (taken off the queue; Bellman-Ford explores the same ones many times). After a repair, only the junctions and the time of that repair are shown.

The animation is slowed down: the real searches take milliseconds. The time for A* with landmarks leaves out measuring the city, which happens once when a city loads.

With **Fastest** on, the first point becomes the driving time and length of two routes, each with a line in the colour it has on the map: the fastest one and the shortest one. If the algorithm missed the fastest route, its own is called "this route", with how much slower it is.

## How it works

- Plain JavaScript and WebGL 2. No libraries, no framework, no build step.
- A search runs to the end first and logs the order it visited junctions. Each street gets the moment it lights up, and the graphics card compares that with a clock. That is why pausing and scrubbing are instant, even with 87,000 streets.
- Streets are the ones open to cars, with one-way streets respected (in Venice and Fez, the ones open to walkers). Only junctions that can be reached from each other are kept, so every trip has a route until you close roads. Distances are in metres, or in seconds with **Fastest** on.
- The hills are a grid of heights, 100 metres apart, made from the moments the junctions were first explored. The streets are drawn on top of it, so the hill hides what is behind it.
- A closed road gets an endless length, so no algorithm takes it.
- With driving times, the guess of A* and its relatives is the straight line at the highest speed anywhere on the map with the traffic of that moment. It can never be too high, so they still find the fastest route. But it is a vaguer guess, so they often explore more junctions than they do for the shortest one.
- New traffic changes nearly every street, so all algorithms start over then, also the two that repair.
- Positions are rounded to a metre, so some streets came out shorter than the straight line between their ends. They get the straight-line length, because A* and its relatives rely on that never happening.

| File | What is in it |
| --- | --- |
| `search.js` | The algorithms |
| `graph.js` | Unpacks a city into flat arrays, and finds the roads under the pointer |
| `traffic.js` | Driving times and the made-up traffic |
| `map.js` | The WebGL drawing, flat and as hills |
| `sound.js` | The notes that build up as a search gets closer |
| `app.js` | Controls, clock, steps, closed roads and links |
| `cities/` | One file per city |
| `preview.jpg` | The picture that shows when someone shares the link |
| `tools/` | Prepares the city files, checks the algorithms, tests the page |

Run it locally with any web server, for example `npx serve`. `npm run check` runs every algorithm on random trips in every city, with and without closed roads, by distance and by driving time with different traffic, and fails if two exact ones disagree. `tools/hands.mjs`, `tools/roads.mjs`, `tools/drive.mjs` and `tools/hills.mjs` click through the page in a real browser.

After changing the code, run `node tools/stamp.mjs` before pushing. It puts a fingerprint of each file in `index.html`, so visitors get the new version instead of an old copy. The page also checks for a newer version when it opens, and loads it by itself. `tools/fresh.mjs` tests that.

To rebuild the maps: `pip install pyarrow numpy scipy "shapely>=2.1"`, then `python tools/fetch.py raw` and `python tools/build.py raw`, with an empty folder `raw`. Cities are listed in `tools/cities.py`.

## Map data

Streets, speed limits and water come from [Overture Maps](https://overturemaps.org) (release 2026-12-16), which builds on [OpenStreetMap](https://www.openstreetmap.org/copyright). © OpenStreetMap contributors, available under the [Open Database License](https://opendatacommons.org/licenses/odbl/). The city files in `cities` are derived from it and carry the same licence.
