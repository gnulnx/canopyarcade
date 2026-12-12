# Canopy Arcade

Choose from four cabinets: Barrel Bound, a six-stage 3D platformer, Lumen Drift, an isometric hopper across five orbital relay stations, AstraLinks, a coastal golf game with daily challenges, ranked rounds, LAN matches and a course builder, and Neon Excite, a four-rider motocross racer.

![Two explorers climbing Lantern Falls](docs/gameplay.png)

## Run locally

Use Node.js 24 or 22.13+ with npm for all four cabinets. Node 20.19+ also runs the arcade, with golf rankings and Daily Hole disabled because Node 20 lacks built-in SQLite. Barrel Bound, AstraLinks and Neon Excite use WebGL 2. Lumen Drift uses Canvas 2D.

```sh
git clone https://github.com/gnulnx/canopyarcade.git
cd canopyarcade
npm ci
npm start
```

Open the [arcade floor](http://127.0.0.1:3000/) and select a cabinet. All four games also work at the network address printed by the host. Barrel Bound and Lumen Drift keep their high scores and sound preferences in the browser. The host serves the fonts and art locally.

If the host is already running, `npm start` prints its title screen and LAN links and exits.

## Neon Excite

**Solo** is the default. Choose a circuit and click **Start solo race** to race three AI riders. The race runs in your browser and needs no LAN connection once the page loads.

**Play LAN** opens the shared grid. The first rider hosts automatically. Share the displayed `/neon.html?lan=1` link with friends on the same Wi-Fi. Guests choose a nickname and bike color and click **Ready**. The host picks a circuit and clicks **Start race**. AI fills vacant seats and takes over any rider who disconnects. If the host leaves, the next connected rider becomes host.

Select **Seeded Series** to generate a two-lap course. The game supplies a seed, and you can enter your own to share its sequence. The same seed and run number reproduce the course. When a race closes, the series immediately loads the next run for everyone and shows the previous results during the three-second countdown.

Race two laps. Use **W/S or Up/Down** to change lanes, **D or Right** to accelerate on the ground and pitch down in flight, and **A or Left** to wheelie on the ground and pitch up in flight. Release both pitch controls to hold your angle. Touch controls appear on touchscreens. Hold **Space or Shift** for turbo. A cyan chevron removes 45 heat. An overheated engine cuts out for 2.5 seconds.

Sunset Circuit opens with a tabletop and a long downhill landing. On Ion Causeway and Voltage Divide, climb one mound and aim for the blue-edged back of the next. The two-distance jump has a near landing for throttle speed and a farther one for turbo. Land within 22° of the slope for a speed burst. Beyond 45°, a wipeout costs 1.5 seconds. Wheelies carry speed over mud and oil and add lift at takeoff. Riders have 45 seconds to finish after the winner crosses the line. The results show both lap splits and total time. After racing a fixed circuit, the host can choose **Play again** to reopen the grid.

Both modes use the same simulation at 60 fixed steps per second. The LAN server broadcasts at 20 Hz. Course layouts and dimensions live in `src/neon/tracks.js`. Three.js geometry, Canvas artwork, and Web Audio synthesis provide all race graphics and sound.

## Lumen Drift

Pilot the moon-moth courier across five stations. Land on every relay to light it, then return to the gold dock. Consecutive charging landings build a score multiplier. Four charging landings fill a pulse that lights adjacent relays, clears meteors and briefly stuns patrol drones. Red rings warn of meteor impacts. Violet gates take you to their twin, and split relays need two charges.

Hop with WASD or the arrow keys. A or Left hops upper left, W or Up hops upper right, S or Down hops lower left, and D or Right hops lower right. Space fires a pulse and Esc pauses. Touch players can tap neighboring tiles or use the four diagonal buttons. A lost suit returns you to the dock with your lit relays intact.

### Fly together over Wi-Fi

Run `npm start` on one computer. Open Lumen Drift and select **Fly together · LAN**. Send **Copy invite** to the second player, or open the printed **Lumen Drift: fly together** address on both computers. When both couriers are seated, either player can select **Launch together**.

P1 wears orange and P2 wears blue. Each keyboard or touchscreen controls its own courier. Both players share relays, score and pulse energy. Edge guards catch accidental hops into space. A meteor or drone sends the affected courier back to the dock with unlimited recoveries. Either courier can dock to finish the sector. Co-op records are separate from solo records.

Either player can pause and resume. A dropped connection pauses the board and reserves the seat for two minutes. Reload the same tab to reclaim it. **Leave co-op** ends the flight for both players. A separate two-seat Lumen room runs alongside the Barrel Bound cabinets on the same host and port.

## Barrel Bound on two computers

Run **one** host with `npm start` (or `npm run lan`). Leave that terminal running. Open the network address printed by that host on both computers; starting a host on each computer creates separate games. Under **Two computers · LAN**, choose the same mode on each screen. The first player chooses the starting stage. Copy the cabinet link from the waiting screen and open it on the other computer to join the matching mode.

- **Climb Together** puts two climbers on the same stage. Either of you can click **Start Co-op** when both have joined. Each keyboard drives its own climber. You share the score, keep separate lives, and either climber can ring the bell. A teammate who runs out of lives rejoins the next stage with one life.
- **Take Turns** gives each player a separate run. P1 clicks **Start Turn**, and the other player watches live. A lost life or a bell passes control. Each player's stage, lives, checkpoint, and score carry over between turns. The higher score wins.

On either computer, use the arrow keys and Space, or WASD and F. Esc or P pauses and resumes; in Take Turns, the active player controls pause and resume. Switching away from the game also pauses it. If controls stop arriving over the network, the host pauses within 1.5 seconds.

A disconnect pauses the game and reserves that seat for two minutes. Reloading the same tab reconnects to the same paused run; resume when both players are back. Progress lives in the running host, so restarting the host ends the match. Either player can choose **End Game** to release both seats and return both browsers to the main menu. Finishing a match releases the seats immediately and leaves the final score on each screen. Selecting a mode for a new game starts with fresh lives, scores, hazards and checkpoints. To play alone again, choose **Play Solo**. In a local game, use **Esc → Main Menu → Play Solo**.

If one screen keeps waiting, check that both computers opened the same host address and selected the same LAN mode. Allow the host through your computer's firewall for your home network. The default port is 3000; set `BARREL_PORT` to choose another. Keep LAN hosting on your trusted home network.

## Controls

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Move | Left / Right | A / D |
| Climb a ladder | Up / Down | W / S |
| Jump | Space | F |
| Pause | Esc or P | Esc or P |

Solo mode also accepts the second key layout and has on-screen controls on touch devices. Select **Share Keyboard** on the title screen for simultaneous local co-op.

## Play

Reach the golden bell on the highest platform. Some barrels turn at ladder openings, roll down the rungs, and continue across the lower floor. Coins earn 50 points, jumping a barrel earns 100, and reaching a higher floor earns 100. Faster clears earn a larger time bonus. The highest ladder reached becomes each explorer's respawn checkpoint.

The mines have flame vents that flash before firing. On Frostfall Peak, braking takes longer and shimmering ice warns of falling icicles. Each player starts with three lives. Either co-op player can finish the stage. A partner who ran out of lives rejoins the next stage with one life.

High scores and sound preferences are saved in the current browser.

The stages are Jungle Ruins, Ember Mines, Frostfall Peak, Lantern Falls, Crystal Grotto, and Clockwork Harbor. The last three add alternate ladders that both explorers and barrels can use.

## Production build

```sh
npm run build
npm run preview
```

The built pages are in `dist/`. Run the Node host alongside Vite for LAN and rankings. Scene geometry, characters, and barrel animation are in `src/world.js`. Movement and collisions are in `src/game.js`, and stage layouts are in `src/levels.js`.

## Checks

```sh
npm test
npx playwright install chromium
npm run test:browser
npm run test:golf-browser
npm run test:neon-browser
```

The Node tests cover the simulation, browser connection lifecycle, and real WebSocket matches. The browser check launches two independent Chromium browsers and exercises solo, shared keyboard, LAN co-op, alternating turns, reloads, pause, end game and results. Screenshots and results go into the ignored `artifacts/browser/` folder. Linux CI uses `npx playwright install --with-deps chromium` to install browser system dependencies as well.

GitHub Actions runs the Node tests and production build on Node 20, 22 and 24, plus arcade and golf browser checks on Node 22. See [the LAN review](docs/LAN_REVIEW.md) for the state lifecycle and regression coverage.

<details>
<summary>Artwork and generation prompts</summary>

**Lumen Drift cabinet and environment** — Created with the built-in ImageGen tool and converted to WebP.

**[Cabinet painting](public/art/lumen-drift.webp)**

Original widescreen illustrated arcade cabinet cover art for Lumen Drift. A small ivory enamel moon-moth courier robot with two long tapered mint-glowing antenna fins, a black glass oval visor with two turquoise square eyes, short articulated boots and a flowing persimmon-orange scarf, caught in a joyous leap between stepped floating isometric hex-metal islands with golden edges and illuminated mint diamond tile insets. Behind it, an enormous blush-apricot ringed planet, dusky indigo and lavender space, staggered floating basalt mesas, distant starlight and sweeping copper orbital paths. Beautiful retrofuturist 1980s Japanese sci-fi paperback gouache illustration with fine printed grain, clear silhouette, adventurous sunset lighting, painterly depth, rich ultramarine shadows. The hero is large, centered slightly right and completely visible with scarf and antennae. Strong foreground platform facets, high drama. Wide landscape 3:2 composition suitable for a game poster. Full bleed illustration only. No typography, no existing game characters, no words, no logos, no borders.

**[Relay sky](public/art/relay-skies.webp)**

Original panoramic game-environment matte painting for a side-on view over an alien cloud ocean at dusk. Wide landscape 2:1 composition. Far upper right a pale apricot ringed planet in a muted blue-violet indigo sky. Low distant flat-topped floating basalt mesas, small ivory weather towers and hanging waterfalls along the far left and far right frame, soft layers of mauve and peach cloud banks across the bottom quarter. Minute sparse stars and a few distant motes. Empty calm open lavender sky through the center and midground where a separate board will be rendered. Nostalgic 1980s science fiction paperback gouache, carefully painted print texture, gentle atmospheric depth, soft cinematic light. Full bleed background plate. No foreground objects, hero, character, game tiles, control panels, writing or borders.

The built-in ImageGen tool created the title art and scenic backdrops. Each stage thumbnail is a crop of its title art. The playable 3D characters, platforms and props are generated from geometry in the game.

**[Jungle Ruins title art](public/art/jungle.webp)**

Use case: stylized-concept. Premium illustrated key art background for an original 3D voxel arcade platform game. Very wide panoramic landscape 2.6:1 composition. Artwork only, absolutely no words, text, logo, labels, UI, frames, or graphic overlay. A spectacular detailed voxel diorama of ancient overgrown jungle ruins. Main action ENTIRELY in the RIGHT 62% of frame. Left 38% is spacious deep shadowy petrol-green jungle, with a few faint layers of trees, destined for typography. On right, a huge expressive chunky dark-chocolate brown voxel gorilla with warm caramel muzzle, fierce brows and blocky cream teeth, facing us at a 3/4 view, holding a horizontal big wooden barrel with two iron hoops over his head with both hands. His whole silhouette including barrel is beautifully framed inside the image, not cropped. He stands on the highest of three staggered, heavily moss-covered block-built temple platforms. A tiny charming blocky explorer in a golden brimmed hat, red neckerchief and teal jacket on a lower platform is facing him. Vine-strung blocky rock terraces, ladders, a rolling barrel, ferns, hanging vines and carved ruins at right, tiny golden motes. Behind is a deep turquoise misty rain forest with immense layered jungle trees and honey-gold shafts of afternoon sunlight descending from top right. Rich stylized 3D voxel key art, tactile intricate cubes and rectangular geometry, crisp hard chamfered edges, AO, warm directional rim lighting, beautifully art directed pixel art game poster. Keep light levels on the artwork vivid and vibrant, with lush emerald, lime, deep teal, golden ochre, mahogany. No flat vector, no mockup, no surrounding page, no text.

**[Ember Mines title art](public/art/mine.webp)**

Premium game key art background, stylish intricate 3D voxel block diorama in a very wide 2.6:1 landscape frame, absolutely no text, lettering, symbols or UI. Stage is Ember Mines, an abandoned volcanic mine, chunky basalt caverns, wooden mine-cart rails, carts, orange hot lava trickling through black stones, golden lanterns, fiery ember sparks, copper ore, wooden beam supports and diagonally braced scaffolding. Left 38 percent of frame is in very deep atmospheric empty shadow for menu text. On right, three staggered block-built climbable platforms linked by wooden ladders. On top of the rightmost platform, a large blocky dark brown gorilla with tan muzzle, fists, expressive brows holding a wooden barrel over his head. Small golden-hatted adventurer in teal jacket and red scarf on the lower platform looking toward him. Zoomed out enough to see a full world with strong silhouette. Richly detailed small bevel blocks, cinematic lighting, tactile shadows, beautiful premium isometric voxel game poster rendered in 3D. Palette burnt orange, deep claret, molten amber, black basalt. No text or logos.

**[Frostfall Peak title art](public/art/frost.webp)**

Premium game key art background, stylish intricate 3D voxel block diorama in a very wide 2.6:1 landscape frame, absolutely no text, lettering, symbols or UI. Stage is Frostfall Peak, high alpine icy peaks, an ice-carved blue medieval watchtower, snow-covered conifers, snow crusted suspended block-stone paths, frosty indigo chasms, warm-lit windows and a glowing summit beacon in the blue hour. Left 38 percent of frame is in very deep atmospheric empty shadow for menu text. On right, three staggered block-built climbable platforms linked by wooden ladders. On top of the rightmost platform, a large blocky dark brown gorilla with tan muzzle, fists, expressive brows holding a wooden barrel over his head. Small golden-hatted adventurer in teal jacket and red scarf on the lower platform looking toward him. Zoomed out enough to see a full world with strong silhouette. Richly detailed small bevel blocks, cinematic lighting, tactile shadows, beautiful premium isometric voxel game poster rendered in 3D. Palette electric ice blue, dusty lavender, indigo, winter moonlight. No text or logos.

**[Jungle Ruins playfield backdrop](public/art/jungle-valley.webp)**

Use case: stylized-concept. Panoramic 2.3:1 landscape environment BACKDROP for a side-view 3D voxel arcade game. a spectacular layered emerald and turquoise ancient jungle valley, giant mossy kapok trees and carved stone ruins framing the sides, a narrow distant waterfall on the far left, warm sunlight piercing a misty canopy, thick tropical broadleaves, elegant depth and golden rays, warm lush green and dark petrol teal. Create beautifully textured premium 3D voxel game art, thousands of fine small cubes with crisp geometric facets, cinematic atmosphere, a lively beautiful environment in deep perspective. Compose as a background plate: distant landscape fills entire frame, lively silhouettes to far left and right, center is a quieter broad open expanse of distant scenery with softer contrasts, suitable for separate game characters and platforms overlaid on top. Wide-angle scenic vista. There is no big foreground block or flat gameplay floor. No characters, no gorilla, no barrels, no coins, no ladders, no level platforms, absolutely no text, no user interface or framing. Beautiful readable surroundings, with a soft rim light and delicate volumetric haze.

**[Ember Mines playfield backdrop](public/art/mine-valley.webp)**

Use case: stylized-concept. Panoramic 2.3:1 landscape environment BACKDROP for a side-view 3D voxel arcade game. a huge atmospheric underground copper mine, deep maroon basalt cliffs, a few minuscule glowing amber lanterns, distant timber built mining galleries on the far sides, distant thin streams of orange lava, light dusty violet haze in a shadowy huge cavern, rich warm copper and burnt amber. Create beautifully textured premium 3D voxel game art, thousands of fine small cubes with crisp geometric facets, cinematic atmosphere, a lively beautiful environment in deep perspective. Compose as a background plate: distant landscape fills entire frame, lively silhouettes to far left and right, center is a quieter broad open expanse of distant scenery with softer contrasts, suitable for separate game characters and platforms overlaid on top. Wide-angle scenic vista. There is no big foreground block or flat gameplay floor. No characters, no gorilla, no barrels, no coins, no ladders, no level platforms, absolutely no text, no user interface or framing. Beautiful readable surroundings, with a soft rim light and delicate volumetric haze.

**[Frostfall Peak playfield backdrop](public/art/frost-valley.webp)**

Use case: stylized-concept. Panoramic 2.3:1 landscape environment BACKDROP for a side-view 3D voxel arcade game. a snowy mountain valley high above the clouds at early winter twilight, glacial blue peaks, soft warm light touching distant lavender high spires, snow-mantled pines flanking the left and right edges, distant ancient stone arch bridges disappearing into mist, cyan sapphire and lilac. Create beautifully textured premium 3D voxel game art, thousands of fine small cubes with crisp geometric facets, cinematic atmosphere, a lively beautiful environment in deep perspective. Compose as a background plate: distant landscape fills entire frame, lively silhouettes to far left and right, center is a quieter broad open expanse of distant scenery with softer contrasts, suitable for separate game characters and platforms overlaid on top. Wide-angle scenic vista. There is no big foreground block or flat gameplay floor. No characters, no gorilla, no barrels, no coins, no ladders, no level platforms, absolutely no text, no user interface or framing. Beautiful readable surroundings, with a soft rim light and delicate volumetric haze.

**[Lantern Falls backdrop](public/art/falls.webp)**

Use case: stylized-concept. Premium panoramic 2.6:1 wide landscape background painting for a 3D voxel platform game named Lantern Falls. Illustrate lush Japanese mountain rainforest and ancient stone viaducts; huge tiers of turquoise waterfalls cascade from fern-covered cliffs in the distance; small warm paper lanterns, blossom-pink treetops, a faraway vermilion torii arch on the upper right ridge at twilight. Emerald teal water, pink petals, luminous golden amber lanterns. Richly textured small block built voxel diorama, gorgeous layered painterly atmospheric depth, bevel highlights, cinematic side lighting. Wide establishing shot, intricate recognizable silhouettes, beautiful readable surroundings. Left third of the composition is deeply shadowed as a natural place for title text that will be added separately, center is a broad open view through soft mist and the scene's signature landmark is on the right. Art only, absolutely no text or UI, no main characters or gorillas or barrels, no foreground gameplay platforms or ladders. A scenic vista that can serve both as playable level backdrop and chapter title art.

**[Crystal Grotto backdrop](public/art/grotto.webp)**

Use case: stylized-concept. Premium panoramic 2.6:1 wide landscape background painting for a 3D voxel platform game named Crystal Grotto. Illustrate a gigantic subterranean cathedral of amethyst and sapphire crystal, flooded with luminous blue water. Towering crystalline forms and lush little bioluminescent plants frame indigo geodes at the far sides, intricate hidden dwarven ruin details on the right, glowing pink mineral veins and misty distant arches. Amethyst purple, icy cyan, fuchsia, deep blue. Richly textured small block built voxel diorama, gorgeous layered painterly atmospheric depth, bevel highlights, cinematic side lighting. Wide establishing shot, intricate recognizable silhouettes, beautiful readable surroundings. Left third of the composition is deeply shadowed as a natural place for title text that will be added separately, center is a broad open view through soft mist and the scene's signature landmark is on the right. Art only, absolutely no text or UI, no main characters or gorillas or barrels, no foreground gameplay platforms or ladders. A scenic vista that can serve both as playable level backdrop and chapter title art.

**[Clockwork Harbor backdrop](public/art/harbor.webp)**

Use case: stylized-concept. Premium panoramic 2.6:1 wide landscape background painting for a 3D voxel platform game named Clockwork Harbor. Illustrate a sprawling sunset steampunk sky harbor built along coastal cliffs, distant terraced brass foundries, copper airships with delicate rigging, monumental clocktower, waterwheels and gears at far right, glowing windows, small ships and seagulls. Amber golden sunset through apricot clouds, dark blue teal sea and copper roofs. Richly textured small block built voxel diorama, gorgeous layered painterly atmospheric depth, bevel highlights, cinematic side lighting. Wide establishing shot, intricate recognizable silhouettes, beautiful readable surroundings. Left third of the composition is deeply shadowed as a natural place for title text that will be added separately, center is a broad open view through soft mist and the scene's signature landmark is on the right. Art only, absolutely no text or UI, no main characters or gorillas or barrels, no foreground gameplay platforms or ladders. A scenic vista that can serve both as playable level backdrop and chapter title art.

</details>


## AstraLinks

Open [AstraLinks](http://127.0.0.1:3000/golf.html) from the third cabinet. This edition includes the [standalone game](https://github.com/gnulnx/AstraLinks/tree/46ae4a672d3cb5f945780d015096c2162ef11284) in the arcade build and runs on the same port as the other cabinets. The Canopy Arcade logo takes you back to game select. **Clubhouse** returns to the golf menu.

- **Quick Play** starts immediately. Resume a solo round on the same browser and address.
- **Play Ranked** posts verified rounds to this arcade’s leaderboard. Choose a nickname the first time. Each course lists the top 50 personal bests. Use **Get recovery code** in **Leaderboard** to move your player to another device on this host.
- **Daily Hole** gives each player one official attempt per UTC day. You can also practice, share a score challenge or save a PNG scorecard.
- **Play a friend** creates a private two-player invite on this network. **Course Builder** retains existing arcade designs in this browser.

Player profiles, rankings and private matches stay in `data/golf/` on the host. Keep this directory private and persistent. Set `ASTRALINKS_DATA` to choose a separate directory. The arcade does not synchronize scores with [the public AstraLinks game](https://astralinks.foxygnat6.chatgpt.site/). Set `ASTRALINKS_LAN=0` or `ASTRALINKS_BUILDER=0` before `npm start` to disable the respective golf feature. The other cabinets keep their LAN modes.

**Coastal Nine** rewards careful shot placement. It has three par threes, three par fours, and three par fives. Switchback Quarry offers a shortcut over a ridge, Needle Point drops from a bluff over water, and Breaker’s Stair climbs through several fairway levels.

Use **↑** and **↓** to navigate the title screen and **Enter** to select. Open **Courses** and swipe or use **←** and **→** to browse the posters. Select a poster for a full round. **Practice** lets you pick a single hole from any course. Both menus include saved designs. Choose **Quick Play** or **Play a friend** to start.

The default **Tideline Links** round opens with **Stormbreak Cove**, a 155-yard par 3. Finish the hole and choose **Next hole** for **The Narrows**, a 365-yard par 4. Take the broad inland fairway to the left or carry the inlet to the shelf right of the central sand. The nine-hole, par-36 round continues inland via Quarry Road, Cranberry Bog, The Kettle and Hayfield Rise, then returns to the Atlantic for Breakwater, Keeper’s Back and Home Sound. Choose any hole for practice. The clubhouse scorecard shows the full 3,240-yard routing. The original nine remain available separately as **Coastal Nine**.

At Stormbreak Cove, the broad left shoulder catches shorter carries. The pin sits on a narrower shelf to the right. Watch the fescue and flag for wind before setting your line. The power tick accounts for elevation, so allow for wind yourself. The course builder opens a copy of the Coastal Nine when the showcase is selected.

Press **V** to toggle the flyover or choose **Fly over hole** to scout the fairway, hazards, and green. Let the flyover finish or press **Escape** to return to your ball. The HUD gives the elevation change to the pin. A ridge can stop a low shot, and slopes change how far the ball rolls. Each hole gets its own wind, shared by both LAN players. The arrow shows where the wind blows relative to your aim. Headwinds shorten airborne shots, tailwinds carry them farther, and crosswinds push them sideways.

Use the corner brackets or **F** for full screen. **H** hides or restores the controls. The club menu and gold line on the map show full range from the current lie in still air. Judge wind and elevation yourself. The white trail tracks the actual shot through its roll. Rough takes more distance off woods than wedges. Steep shots bury in sand while shallow shots can skip forward. On the putting map, arrows point downhill. Allow for break and control your pace to keep a firm putt from skipping over the cup. Change clubs with **↑** and **↓**. Before starting a swing, choose **Stop** to check the ball after the first hop or **Spin** to pull it back on short grass. Tap again to clear. The selection lasts one shot and is unavailable for putting. Aim with the brass arrows or **←** and **→**. The golfer takes a wider stance with the driver, shortens the swing with a wedge, and rocks the shoulders to putt. On birdie putts from five yards or farther, watch the golfer as the ball nears the cup.

Choose a club and aim, then press **Space** or tap the swing button three times. Start the backswing, set power, and strike as the needle crosses the green line. The gold tick marks suggested power. The putter scales to your distance and elevation. A half backswing gives the suggested pace for a reachable putt, and a full backswing is required at the 24-yard limit. The green still determines the break. Early strikes pull left and late strikes push right. Water or an out-of-bounds shot adds one penalty stroke and returns the ball to its previous lie. Each hole has a 12-stroke pickup limit.

For LAN stroke play, the first player selects a course, **Play a friend**, then **Create invite**. Open the link on another device on the same network and choose **Join match**. The printed `/golf.html?lan=1` link still opens a shared LAN room. Players alternate shots until both finish the hole. Player 1 advances the scorecard. The host provides the selected course to both devices, including custom designs.

Open **Course builder** to edit a copy of the selected course or start a new one. Add up to 18 holes and place tees, pins, fairway bends, ponds, bunkers, and trees. Select **Hill**, **Valley**, or **Undulations**, set the height or depth and brush dimensions in yards, then click the map. Overlap brushes to shape ridges, saddles, and basins. Use **Preview hole in 3D** to check the terrain before saving. Export and import JSON files to share designs or keep backups.
