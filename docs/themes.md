# Replay themes

Open the player and editor from the same address in Edge or Chrome. For example, use [the player](http://127.0.0.1:5500/replay-player/) and [the editor](http://127.0.0.1:5500/theme-editor/) together. Switching between localhost and 127.0.0.1 or changing ports creates separate browser storage.

## Choose a library

Use **Library → Choose folder** in the player or **Folders → Choose library** in the editor. Pick a dedicated folder outside the Live Server project so saving files will not reload the player. The browser remembers the directory handle. If access expires, use **Reconnect** to request permission again. Read-only access allows opening existing files.

The player stores replay files at the library root. **Save in library** writes a named folder under Themes.

```text
My replays/
  Halls.btnks
  Themes/
    Midnight/
      theme.json
      asset-1.png
      asset-2.webp
```

**Export folder** asks for a parent directory and creates a named subfolder. **Import folder** expects the folder containing theme.json. Share the whole theme folder. When updating a theme, the editor asks before replacing its manifest and keeps older images.

## Prepare artwork

Use transparent PNG for individual sprites and sheets. Lossless WebP also works. JPEG is suitable for opaque textures. Use a consistent cell size such as 64 × 64 pixels and set Cell W, Cell H and any gaps to match. Use **Full image** for a single sprite. The editor accepts up to 64 images, each at most 16 MB and 16 megapixels.

Select a region, choose an assignment, then use **Assign selection**. The anchor is a fraction of the crop size. A centred sprite uses 0.5 on both axes. Draw turrets and directional projectiles facing right, or adjust rotation in degrees. The version 1 manifest stores image filenames, pixel crops, transforms and colours.

**Apply theme** saves a browser copy and updates open player tabs and map colours. Sprites apply to the player. Saving to disk and applying are independent. Use **New** then **Apply theme** to restore the default look.

## Checks

Run `node --test` for regression tests. The [storage check](http://127.0.0.1:5500/tests/browser/theme-check.html) exercises a temporary browser-managed directory and leaves the chosen library alone. It does not grant access to Windows folders.

## Projectile sizes

Use **Preview projectile** or select a projectile assignment to see it in the live preview. **Show radius outline** overlays half the client sprite width in mint. In replay playback use **Display and shortcuts** → **Projectile radius outlines**. Imported themes keep their existing crop, anchor, rotation and scale. Scale affects artwork only.

| Weapon | Hitbox radius | Sprite size at scale 1 |
| --- | ---: | ---: |
| Regular, rapid, shotgun | 5.5 | 11 |
| Minigun | 5.5 | 8 |
| Grenade, flashbang | 6 | 30 |
| Bottle | 6 | 50 |
| Rocket | 7.5 | 30 |
| Bomb | 22.5 | 48 |
| Sniper | 2.5 | 5 beam width |

100 units make one block. Sprite sizes follow the supplied client code, with the sniper rendered separately as a beam. Bombs use the replay's recorded block size when available, plus three units for artwork. The editor uses the default 0.45-block diameter. The built-in art uses these client dimensions. The map analyser uses projectile hitbox radii. Grenade and bottle radii are provisional, and flashbang uses the same estimate. All other listed radii are developer-confirmed. **Effect / Sniper** takes priority over **Projectile / Sniper**.
