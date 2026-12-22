import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// Read only the JSON literal; legacy viewer scripts never need to execute.
export function inspectLegacyViewer(html) {
  const literal = /^const DATA=(\{.*\});\s*$/m.exec(html);
  if (!literal) throw new Error('Missing legacy viewer DATA assignment');
  const { metadata, map, players, frames, events, powerups } = JSON.parse(literal[1]);
  const eventCounts = {};
  for (const event of events) {
    eventCounts[event.type] = (eventCounts[event.type] ?? 0) + 1;
  }
  const gameplay = events.filter(event => event.t <= metadata.duration);
  const scores = gameplay.filter(event => event.type === 'score');
  return {
    source: 'legacy viewer embedded data',
    metadata,
    mapRows: map.length,
    mapColumns: map[0]?.length,
    rosterSize: Object.keys(players).length,
    snapshotCount: frames.length,
    firstSnapshotMs: frames[0]?.[0],
    lastSnapshotMs: frames.at(-1)?.[0],
    eventCounts,
    pickupIntervals: powerups.length,
    firstPickupInterval: powerups[0],
    firstDeath: gameplay.find(event => event.type === 'death'),
    firstScore: scores[0],
    finalScore: scores.at(-1),
    postGameEvents: events.length - gameplay.length,
    postGamePickupStarts: powerups.filter(pickup => pickup.from > metadata.duration).length
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node tools/inspect-viewer.mjs <viewer.html>');
    const html = await readFile(process.argv[2], 'utf8');
    console.log(JSON.stringify(inspectLegacyViewer(html), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
