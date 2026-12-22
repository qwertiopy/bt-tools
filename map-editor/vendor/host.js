const MODE_TILES = {
	FFA: ["ffaSpawn"],
	TDM: ["redSpawn", "blueSpawn"],
	CP: ["controlPoint"],
	CTF: ["redFlag", "blueFlag"],
}
const WALLS = ["redWall", "blueWall", "redWallPale", "blueWallPale", "wall", "fence", "bounce"];
const SPAWNS = [...MODE_TILES.TDM, ...MODE_TILES.FFA, ...MODE_TILES.CP, ...MODE_TILES.CTF];
const WEAPONS = [6];
const WALLS_AND_SPAWNS = [...WALLS, ...SPAWNS];
const WALLS_AND_WEAPONS = [...WALLS, ...WEAPONS];
const WALLS_SPAWNS_WEAPONS = [...WALLS, ...SPAWNS, ...WEAPONS];
// Portals on the same channel can link; a match opens a random pair per channel, rarely or
// frequently. Fixed portals (a channel of exactly two) are always open instead.
const PORTAL_COLOR_NAMES = ["Red", "Blue", "Purple", "Orange", "Green", "Teal", "Pink", "Grey"];
const PORTALS = PORTAL_COLOR_NAMES.map((_, i) => `portal${i + 1}`);
// The tile each palette portal paints, by the type picked in Tool Options.
const PORTAL_TYPES = {
	rare: { name: "Rare", tiles: PORTALS },
	frequent: { name: "Frequent", tiles: PORTAL_COLOR_NAMES.map((_, i) => `portalFrequent${i + 1}`) },
	fixed: { name: "Fixed", tiles: PORTAL_COLOR_NAMES.map((_, i) => `portalFixed${i + 1}`) },
};

// GENERAL
// TODO: Fix issue where invisible layers are erased. (e.g. placing a wall in TDM deletes FFA spawns)
// - We could show the tile it's about to delete as a red ghost preview on hover
// TODO: Add multiselect functionality
// TODO: Add copy and pasting
// TODO: Add tile moving/nudging

// PAYLOADS
// TODO: Display the path and size of payloads
// TODO: Allow for custom payload paths (e.g. a zig-zag path)
// - We could allow you to place down anchor points for the path and interpolate between them

// FORCE FIELDS
// TODO: Display the size of force fields

var tileset = [
    {
        "id": "base",
        "src": "/mapeditor/assets/base.png",
        "erases": "*"
    },
    {
        "id": "blank",
        "src": "/mapeditor/assets/blank.png",
        "erases": []
    },
    {
        "id": "wall",
        "src": "/mapeditor/assets/wall.png",
        "erases": "*"
    },
    {
        "id": "blueWall",
        "src": "/mapeditor/assets/wallBlue.png",
        "erases": "*"
    },
    {
        "id": "redWall",
        "src": "/mapeditor/assets/wallRed.png",
        "erases": "*"
    },
    {
        "id": "blueWallPale",
        "src": "/mapeditor/assets/wallBluePale.png",
        "erases": "*"
    },
    {
        "id": "redWallPale",
        "src": "/mapeditor/assets/wallRedPale.png",
        "erases": "*"
    },
    {
        "id": "fence",
        "src": "/mapeditor/assets/bulletonly.png",
        "erases": "*"
    },
    {
        "id": "ice",
        "src": "/mapeditor/assets/ice.png",
        "erases": "*"
    },
    {
        "id": "bounce",
        "src": "/mapeditor/assets/bounce.png",
        "erases": "*"
    },
    {
        "id": "roof",
        "src": "/mapeditor/assets/roof.png",
        "erases": WALLS.filter(wall => wall !== 'fence'),
    },
    {
        "id": "forceField",
        "src": "/mapeditor/assets/forceField.png",
        "erases": WALLS_SPAWNS_WEAPONS,
    },
    {
        "id": "blueSpawn",
        "src": "/mapeditor/assets/blueSpawn.png",
        "erases": [...WALLS_AND_WEAPONS, ...MODE_TILES.CP, ...MODE_TILES.CTF]
    },
    {
        "id": "redSpawn",
        "src": "/mapeditor/assets/redSpawn.png",
        "erases": [...WALLS_AND_WEAPONS, ...MODE_TILES.CP, ...MODE_TILES.CTF]
    },
    {
        "id": "ffaSpawn",
        "src": "/mapeditor/assets/ffaSpawn.png",
        "erases": WALLS_AND_WEAPONS
    },
    {
        "id": "controlPoint",
        "src": "/mapeditor/assets/controlPoint.png",
        "erases": [...WALLS_AND_WEAPONS, ...MODE_TILES.TDM]
    },
    {
        "id": "redFlag",
        "src": "/mapeditor/assets/redflag_tile.png",
        "erases": [...WALLS_AND_WEAPONS, ...MODE_TILES.TDM]
    },
    {
        "id": "blueFlag",
        "src": "/mapeditor/assets/blueflag_tile.png",
        "erases": [...WALLS_AND_WEAPONS, ...MODE_TILES.TDM]
    },
    ...Object.values(PORTAL_TYPES).flatMap(type => type.tiles).map(id => ({
        "id": id,
        "src": `/mapeditor/assets/${id}.png`,
        "erases": WALLS_SPAWNS_WEAPONS
    })),
    {
        "id": "weapon",
        "src": "/mapeditor/assets/weapon-10.png",
        "erases": WALLS_AND_SPAWNS
    },
    {
        "id": "rapid",
        "src": "/mapeditor/assets/weapon-05.png",
        "erases": WALLS_AND_SPAWNS
    },
    {
        "id": "bomb",
        "src": "/mapeditor/assets/weapon-01.png",
        "erases": WALLS_AND_SPAWNS
    },
    {
        "id": "flashbang",
        "src": "/mapeditor/assets/weapon-06.png",
        "erases": WALLS_AND_SPAWNS
    },
    {
        "id": "rocket",
        "src": "/mapeditor/assets/weapon-02.png",
        "erases": WALLS_AND_SPAWNS
    },
    {
        "id": "grenade",
        "src": "/mapeditor/assets/weapon-03.png",
        "erases": WALLS_AND_SPAWNS
    },
    {
        "id": "sniper",
        "src": "/mapeditor/assets/weapon-04.png",
        "erases": WALLS_AND_SPAWNS
    },
    {
        "id": "shotgun",
        "src": "/mapeditor/assets/weapon-07.png",
        "erases": WALLS_AND_SPAWNS
    },
    {
        "id": "minigun",
        "src": "/mapeditor/assets/weapon-08.png",
        "erases": WALLS_AND_SPAWNS
    },
    {
        "id": "bottlebomb",
        "src": "/mapeditor/assets/weapon-09.png",
        "erases": WALLS_AND_SPAWNS
    }
    
];



/* global TileMap, hotkeys */


// Real native binary, tile mutation, erase, attribute and rotation APIs; sprites are inert objects.
window.TileMap=TileMap;
const w=24,h=14;const doc=fromBlockTanksToTilemap({map:Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>(!x||!y||x===w-1||y===h-1)?1:0)),roof_spawns:[],power_up_spawns:[],red_spawns:[],blue_spawns:[],ffa_spawns:[],control_points:[],red_flag_spawns:[],blue_flag_spawns:[],force_field_spawns:[],portals:[]});
window.map=Object.create(TileMap.prototype);
function field(key,value){key.set(window.map,{value,writable:true});}
function hostState(d){field(_width,d.width);field(_height,d.height);field(_tileset,tileset);field(_layers,d.layers.map((grid,l)=>({grid,emptyType:l?'blank':'base',spriteMap:grid.map(row=>row.map(()=>({angle:0,texture:{}})))})));field(_attributes,d.attributes);field(_immutableGrid,d.editorInfo.immutableGrid);field(_tileRotations,d.rotations);field(_textures,tileset.map(()=>({})));field(_element,document.getElementById('game'));field(_clearOnErase,true);field(_tileSize,50);field(_actionHistory,{});}
hostState(doc);_findInTileSet.add(window.map);_fireEvent.add(window.map);_updateRotation.add(window.map);_historyAddAction.add(window.map);
map.initializeHistory=()=>{};map.resize=(w,h)=>{const old=readNative();const next={...old,width:w,height:h,layers:old.layers.map((g,l)=>Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>g[y]?.[x]??(l?'blank':'base')))),rotations:old.rotations.map(g=>Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>g[y]?.[x]??0))),editorInfo:{...old.editorInfo,immutableGrid:Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>old.editorInfo.immutableGrid[y]?.[x]??false))}};hostState(next);};
window.readNative=()=>({width:_width.get(map).value,height:_height.get(map).value,layers:structuredClone(_layers.get(map).value.map(l=>l.grid)),attributes:structuredClone(_attributes.get(map).value),rotations:structuredClone(_tileRotations.get(map).value),editorInfo:{emptyTypes:['base',...Array(6).fill('blank')],tileSize:50,clearOnErase:true,immutableGrid:structuredClone(_immutableGrid.get(map).value)}});
window.createMapBorder=()=>{for(let y=0;y<map.getHeight();y++)for(let x=0;x<map.getWidth();x++)if(!x||!y||x===map.getWidth()-1||y===map.getHeight()-1){map.setImmutable(x,y,false);map.setTile(x,y,0,'wall');map.setImmutable(x,y,true);}};
createMapBorder();window.switchMode=mode=>localStorage.setItem('editingMode',mode);window.showPrompt=()=>parent.document.getElementById("saveMap").click();
