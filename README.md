# BT Tools

A browser-based toolkit for BlockTanks players and map makers.

**[Open BT Tools](https://qwertiopy.github.io/bt-replay-analyser/)**

## Tools

| Tool | What you can do |
| --- | --- |
| Replay Player | Watch `.btnks` recordings, import replay archives and export `.btnks` files or MP4 clips. |
| Map Editor | Create, edit, import and export maps. |
| Map Analyser | Explore visibility regions, positions, projectile paths and ricochet angles. |
| Theme Editor | Customize colours, sprites and artwork, then apply your theme across supported tools. |
| Practice Arena | Practice against configurable bots. |
| Projectile Analyser | Analyse projectile behaviour using replay recordings. |

## Getting started

Open the website and select a tool from the dashboard. No BlockTanks account or browser extension is required.

- Import recordings using the Replay Player. Use its **Map** menu to open a replay map in the Map Editor or Map Analyser.
- Transfer maps between the editor and analyser using **Analyse map** or **Full editor**.
- Select **Apply theme** in the Theme Editor to use your custom theme.

## Creating and sharing themes

- In the Theme Editor, name your theme and open **Details** to add an artist name, version and description.
- Select **Template → Download template** for a labelled PNG. Draw inside the transparent squares, keep the original canvas size and save with transparency. Choose **Template → Import painted PNG** to assign the painted squares automatically. Empty squares leave existing sprites alone.
- To update artwork, choose its image under **Spritesheet** and select **Replace sheet**. Keep the sprites in the same places to reuse the crops, anchors and transforms.
- Open **Library → Save current theme** to keep a thumbnail and editable copy in this browser. **Apply** uses a saved theme without changing your draft. **Edit** opens it in the editor. Use a different name to save a variation.
- Select **Export theme** to download one `.bttheme` file with the images, settings and preview. Drop it into the editor or choose **Import theme**, then select **Apply theme** to use it. For an existing folder containing `theme.json`, use **Folders → Import folder**.

## Playing and watching in the Practice Arena

- Open **Settings** and choose your role. Pick a profile and the number of copies in each row. For a 3v3, choose **Spectate**, **3× Ares** on Blue and **3× Athena** on Red. Use **+ Add bot** to mix profiles and **×** to remove a row. Changes under **Bot profiles** apply to every copy of that profile. Each side can field as many bots as you have profiles, space permitting. Your tank is separate from the bot counts. Select **Apply and restart**.
- Move with WASD or the arrow keys, aim with the mouse and hold left click to fire. Hold G and left-drag to reposition the nearest bot. Press **P** to pause or resume. Press **H** to hide or restore the interface, including the pause menu. Press **Escape** to return to the controls.
- FPS appears next to the score during play. Click the FPS counter or press **F3** to see actual and target ticks per second, frame times and bot workload. The chart shows the last two seconds. Its dashed line marks 60 FPS. Pause to inspect the last readings or select **Clear** to start a fresh measurement.
- Press **T** to cycle through 0.25×, 0.5×, 1×, 1.5×, 2×, 5× and 10×. Recordings keep their original game timing.
- In **Settings**, choose coordination separately for Blue and Red. **Independent** lets each bot pick its own target and timing. **Coordinated** lets teammates focus on a shared target and time their spreads together. Choose **Advanced** to plan attacks across the whole team, share corner coverage against different targets and spread ammo use across teammates. In Advanced, a sniper row commits the aim of all its bullets when the charge starts.
- Under **Prediction and timing**, adjust **Wall memory after impact** to control how long a bot avoids repeating its team's spread against the same target after the expected hit. The default is 500 ms. Set it to 0 to use only live shots.
- Under **Bot profiles**, choose a bot, enable **Custom traits** and open **Planner preferences**. Adjust target priorities, expected human reaction time, maximum wait and Tower positioning. In **Advanced**, raise the shot cost to conserve ammunition or the bank cost to favour direct shots. Each cost reduces the estimated coverage score in percentage points. Use **Reset preferences** to restore these values for the selected bot.
- In **Advanced**, use flexible attack rows to let bots split fire across two volleys up to half a second apart. Set **Maximum wait (ms)** to limit how long a bot can hold fire for a team spread. Press **F3** to see the latest tempo forecast. Bots check the shot again before firing.
- To set up coordinated finishes, give one bot a regular or rapid spread and teammates single-shot rows. Press **F3** to see the opening shot count, the finishing bot and the planned delay in ticks.
- Under **Planner preferences**, raise **Position denial (%)** to steer opponents away from cover or **Counterattack risk (%)** to prioritize exits that let opponents shoot back and discourage exposed sniper charges. Set either to **0** to disable that preference. On Tower, include single regular or rapid shots in the cycle to let bots prefire an exit. The **F3** forecast shows estimated reachable exit regions before and after the attack and possible return-fire timing in ticks. Other maps use direct sightlines for these estimates.
- In **Advanced**, raise **Corner containment (%)** to favour cutting off escape routes around cover with regular or rapid shots. Set it to **0** to disable corner prefires for that bot. On Tower, raise **Firing angle bonus** to give priority to exits that would let the opponent fire on teammates.
- Choose **Corner denial → Exits only** to prevent full crossings, or **All peeks** to cover even a brief appearance on the firing line. With **All peeks**, teammates open the lane with the earliest shot and can fire a slower follow-up at the same time if it frees up ammo sooner. Use single-shot rows and a short rhythm to keep a lane covered. Longer waits, changing angles and the five-bullet limit can leave gaps.
- Turn on **Corner push** under **Planner preferences** to fire sooner as the bot rounds a corner and exposes new space behind it. It works with either corner denial setting. Moving straight along the firing line keeps the normal spacing at the corner.
- Set **Max attack distance** in blocks to limit how far bots shoot. The predicted target center must be in range. Outer shots in a spread only need to reach the edge of the predicted hitbox. Bank shots count both legs. Leave it blank for unlimited range.
- Set **Fake ping** to delay your movement, aim and fire by the entered milliseconds. It affects only your tank. Set **Reaction time** under **Shared settings** to delay bot aim and dodging. Leave a custom profile’s reaction time blank to use the shared value or enter 0 for an immediate response.
- Set **Attack rhythm (ticks)** to the minimum wait between volleys. There are 120 ticks per second. Use **0** for no wait and no lead, **1** to lead using the latest observed movement, or a longer rhythm to average movement between attacks. For example, **12** ticks is 0.1 seconds.
- In **Attack cycle**, leave **Delay (s)** blank to use the rhythm or enter a longer wait in seconds. Set it to 0 to group rows into one spread. For a flexible two-shot attack, add two rows with one regular bullet each and set both delays to 0. With two slots free the bot fires both together. With one slot free it fires once and waits until the attack rhythm has elapsed and a slot is free. A single five-shot row waits for a full spread. In **Coordinated** and **Advanced** modes, bots firing the same projectile from similar angles can share a five-shot spread. Teammates add only the outer shots needed to cover wider dodges, or hold fire if both edges are covered. Sniper rows charge separately from instant shots.
- Set **Reaction time** to 0 for bots to dodge bullets immediately and react to sniper beams on the first frame of warmup. A bot already charging its own sniper holds its position and aim until it fires. Turn off **Dodge incoming shots** to disable evasion.
- Choose **Spectate** from the start screen for a bot match. Click a tank or use the camera menu to follow it. Switch tanks with the left and right arrows. Press Space to see the full map.
- Press Enter to open chat, then Enter to send or Escape to cancel. Messages reach other arena tabs in the same browser profile on this site. Each tab runs its own match.

### Editing a TAS against bots

1. Choose your map and bot settings, join Blue or Red and select **TAS mode**. This opens a separate match. Each frame lasts 1/120 second.
2. Select **Record** to append live play with WASD and the mouse. Press **Esc** to stop. To enter frames manually, toggle WASD, click the map to aim or enter an angle in degrees, and toggle **Fire** with F. Set **Frames** to repeat the input. Press **Space** to apply it and step forward.
3. Use the timeline, frame number or left and right arrows to view the moment before a frame. **Apply & step** replaces inputs and keeps later frames. **Insert** shifts them forward. **Delete** removes the selected count. **Undo** reverses the last edit.
4. Select **Play** to watch from the selected frame or **Replay** to watch from the beginning at the end of the timeline. Use the speed menu for slow motion.
5. **Back to menu** keeps your timeline until you restart, change maps, apply settings or reload the page. Use **Save inputs** before leaving. To reproduce a run, choose the same map and settings before using **Load inputs**. TAS files contain only editable inputs and do not appear in the replay library.

### Exporting a .btnks replay

- In **Replay Player**, open a decoded replay JSON or an Arena recording from **Library** and select **Export .btnks** to download the entire replay.
- In **Practice Arena**, pause and select **Export .btnks**. In TAS mode, stop recording or playback first. Export includes the full timeline. Use **Save inputs** to keep an editable TAS file.
- To convert decoded JSON from the command line, run `node tools/encoder.mjs replay.json -o match.btnks`. Choose a new output name to avoid overwriting an existing file.

### Saving arena replays

Practice and spectator matches save automatically to **Local library → Replays** in this browser. Each match has one entry, updated every five seconds and when you pause. Resume to keep recording the same match. Restart to begin a new one.

Press Escape and choose **Watch replay** to open the latest save in Replay Player. Choose **Save JSON** to save a replay JSON file to your workspace’s **Replays** folder or download it without a workspace. Chat messages are excluded.

### Bot profiles and chat commands

New browsers start with Ares, Athena, Echo, Apollo, Kevin, Pike, Rook and Zephyr. To switch an existing roster, choose **Export all** for a backup, then **Use default roster**. Review your team slots before choosing **Apply and restart**.

Under **Settings → Bot profiles**, select a bot and choose **Export selected**, or choose **Export all** to share your collection in one `.btbots` file. Use **Import profiles** or drop the file into Arena settings. Identical profiles are skipped. Different bots with the same name get a numbered suffix. Imported bots keep their behaviour even if your shared settings differ. Assign them to team slots and choose **Apply and restart** to save, or **Cancel** to discard the import.

Open **Settings → Bot profiles** and select a bot or choose **Add profile** to create more than the eight defaults. Give it a unique name and enable **Custom traits** to set its follow distance, attack rhythm, dodging and attack cycle. Choose **Apply and restart** to save the profiles in this browser. Bots without custom traits use **Shared settings**. You can assign the same profile to several slots. Editing it changes every copy. Use **Remove profile** to delete an extra profile when you apply your settings.

Press Enter and type a command. Names can contain spaces and ignore capitalisation. Commands affect only your current match. Restarting restores your configured teams.

| Command | Action |
| --- | --- |
| `/bots` | List active tanks and saved bot names. |
| `/spawn Nova` | Add Nova to the opposing team, or the smaller team when spectating. Repeat to spawn `Nova #2`, then use its full name in commands such as `/kick Nova #2`. |
| `/summon Nova` | Bring Nova to open ground near you, the tank you’re watching or the map centre. |
| `/switch Nova` | Move Nova to the other team. Use `/switch me` to change your own team. |
| `/spectate Nova` | Follow Nova while AI controls your tank. Use `/spectate me` to return. |
| `/kick Nova` | Remove Nova from this match and keep the saved profile. |
| `/help` | Show the command list. |

## Choosing a practice map

Open **Local library → Maps** and choose **Practice**, or click the map name in the Practice Arena. The arena opens on **Tower** by default. Select **Smog** or a saved map to restart practice there.

Open **Position matrix** on Tower to inspect a shooter row and target column. Hover to preview, click to select, or enter position numbers. Press **M** during play or spectating to see firing positions against the highlighted bot’s target. Mint shows direct fire, amber shows bounces and purple shows both. The dashed line leads to the bot’s planned firing spot.

On Tower, set **Follow distance** for your preferred spacing and **Max attack distance** to limit shot length. Bots can move away from their preferred spacing to find a clear shot. Snipers seek direct angles. Regular and Rapid shots can also use a wall bounce.

- Choose **Import map** to name and save a JSON or `.tilemap` file in this browser. Use **Rename** to change its name later.
- In the Map Editor or Map Analyser, use **Maps → Save to map library** to name a copy for practice.
- Maps in a connected workspace’s **Maps** folder also appear in the list. Renaming one changes its label in this browser and leaves the filename unchanged.

## Exploring visibility

In the Map Analyser, choose **Bounce isovist**. Click open floor to place the shooter, then hover over a target to see each route, aim angle, total distance and bounce point. Open **Firing angles by wall** for the available angle ranges. Choose a projectile for its radius, or **Point** for a zero-radius ray. Leave **Max attack distance** blank for unlimited range.

For position analysis, select **Visibility regions**, choose **A · Shared exposure** or **B · Common witness**, then click **Analyse visibility**.

Use **Exposure** to switch between direct fire, one bounce, or both. A reflected route lists the reflecting wall first and the destination wall second. Choose **Include all faces** to count perimeter walls. Set **Visibility radius** to limit the total distance to the destination wall, then run the analysis again.

Click an overlap to inspect one position or choose **Whole region**. Enable **Select whole regions** to combine views with one click. The pink outline marks the connected area that belongs to the same set of positions.

Read the colour key to see how many of those positions can see each location. Each position counts once, even when several viewpoints in it can see the same spot. Choose **Open fullscreen viewer** for a larger map.

## Comparing firing positions

In the Map Analyser, select **Visibility regions** and click **Analyse visibility**. The defaults are **B · Common witness** and **⅛ tile**. For Regular or Rapid shots, choose the matching projectile radius before analysing.

Open **Position compatibility**. Enter two position numbers or select them on the map in **Position compare**. Choose **Build selected** to check each selected position against every other position. Enter an optional **Ally** position to estimate crossfire. **Build all** fills the remaining rows.

Read the percentages as estimates from up to four locations per position. **Full coverage** means that every sampled target location is reachable. **Common firing point** means that one sampled shooter location reaches them all. Incoming directions are rounded to 22.5°.

Use **Pause** and **Export map + matrix** to save a partial build or export a finished one. Reopen the `.btmatrix` file through **Maps → Import map**, then choose **Build all** to resume. Regular map exports save the map alone.

## Saving your work

Maps and themes are automatically saved as drafts in your browser. Use **History → Save version** to keep named snapshots.

In Chrome or Edge, use **Tools → Choose folder** to connect an optional local workspace for maps, replays, themes, analysis reports and exports. Without a workspace, use the available download options to save independent copies.

Replay files are processed locally. Browser drafts and settings are specific to your browser profile and may be lost if you clear site data.

BT Tools is an independent community project and is not an official BlockTanks service.
