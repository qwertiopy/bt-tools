# BT Tools

A browser-based toolkit for BlockTanks players and map makers.

**[Open BT Tools](https://qwertiopy.github.io/bt-replay-analyser/)**

## Tools

| Tool | What you can do |
| --- | --- |
| Replay Player | Watch `.btnks` recordings, import replay archives and export MP4 clips. |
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

## Playing and watching in the Practice Arena

- Open **Settings**, choose **Play on Blue**, **Play on Red** or **Spectate**, and set the number of bots on each team. You can add up to eight bots per side, space permitting. Your tank is separate from the bot counts. Select **Apply and restart**.
- Move with WASD or the arrow keys, aim with the mouse and hold left click to fire. Hold G and left-drag to reposition the nearest bot. Press Escape to pause.
- Bots react to bullets and to enemy sniper beams from the first frame of warmup. A bot already charging its own sniper holds its position and aim until it fires. Turn off **Dodge incoming shots** to disable evasion.
- Choose **Spectate** from the start screen for a bot match. Click a tank or use the camera menu to follow it. Switch tanks with the left and right arrows. Press Space to see the full map.
- Press Enter to open chat, then Enter to send or Escape to cancel. Messages reach other arena tabs in the same browser profile on this site. Each tab runs its own match.

### Saving arena replays

Practice and spectator matches save automatically to **Local library → Replays** in this browser. Each match has one entry, updated every five seconds and when you pause. Resume to keep recording the same match. Restart to begin a new one.

Press Escape and choose **Watch replay** to open the latest save in Replay Player. Choose **Save a copy** to save a replay JSON file to your workspace’s **Replays** folder or download it without a workspace. Chat messages are excluded.

### Bot profiles and chat commands

Open **Settings → Bot profiles** and select one of eight bots. Give it a unique name and enable **Custom traits** to set its follow distance, attack rhythm, dodging and attack cycle. Choose **Apply and restart** to save the profiles in this browser. Bots without custom traits use **Shared settings**. Matches with more than eight bots reuse profiles with numbered names.

Press Enter and type a command. Names can contain spaces and ignore capitalisation. Commands affect only your current match. Restarting restores your configured teams.

| Command | Action |
| --- | --- |
| `/bots` | List active tanks and saved bot names. |
| `/spawn Nova` | Add Nova to the opposing team, or the smaller team when spectating. |
| `/summon Nova` | Bring Nova to open ground near you, the tank you’re watching or the map centre. |
| `/switch Nova` | Move Nova to the other team. Use `/switch me` to change your own team. |
| `/spectate Nova` | Follow Nova while AI controls your tank. Use `/spectate me` to return. |
| `/kick Nova` | Remove Nova from this match and keep the saved profile. |
| `/help` | Show the command list. |

## Choosing a practice map

Open **Local library → Maps** and choose **Practice**, or click the map name in the Practice Arena. The arena opens on **Tower** by default. Select **Smog** or a saved map to restart practice there.

- Choose **Import map** to name and save a JSON or `.tilemap` file in this browser. Use **Rename** to change its name later.
- In the Map Editor or Map Analyser, use **Maps → Save to map library** to name a copy for practice.
- Maps in a connected workspace’s **Maps** folder also appear in the list. Renaming one changes its label in this browser and leaves the filename unchanged.

## Exploring visibility

In the Map Analyser, select **Visibility regions**, choose **A · Shared exposure** or **B · Common witness**, then click **Analyse visibility**.

Click an overlap to inspect one position or choose **Whole region**. Enable **Select whole regions** to combine views with one click. The pink outline marks the connected area that belongs to the same set of positions.

Read the colour key to see how many of those positions can see each location. Each position counts once, even when several viewpoints in it can see the same spot. Choose **Open fullscreen viewer** for a larger map.

## Saving your work

Maps and themes are automatically saved as drafts in your browser. Use **History → Save version** to keep named snapshots.

In Chrome or Edge, use **Tools → Choose folder** to connect an optional local workspace for maps, replays, themes, analysis reports and exports. Without a workspace, use the available download options to save independent copies.

Replay files are processed locally. Browser drafts and settings are specific to your browser profile and may be lost if you clear site data.

BT Tools is an independent community project and is not an official BlockTanks service.
