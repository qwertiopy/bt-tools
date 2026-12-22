// Useful notes
// BlockTanks maps store positions in pixels instead of blocks. One block is 100 pixels.


function fromBlockTanksToTilemap(map){
    var height = map.map.length;
    var width = map.map[0].length;

	let layerCount = 7

	// Create empty rotation set (version 4 requires this)
	let rotations = [];
	rotations.length = layerCount;
	let layer = [];
	layer.length = height;
	let row = [];
	row.length = width;
	row.fill(TileMap.rotation_types.UP);
	layer.fill(row);
	rotations=Array.from({length:layerCount},()=>Array.from({length:height},()=>row.slice()));

    var final = {
        width:width,
        height:height,
        layerCount: layerCount,
        version: 4,
        editorInfo:{
        	clearOnErase:true,
        	emptyTypes: ["base", "blank", "blank", "blank", "blank", "blank", 'blank'],
        	tileSize: 50
        },
        attributes:[],
        rotations: rotations,
    };
    
    // Create immutable data, but don't make anything immutable. The editor itself will take care of that.
    let grid = [];
    for(let i=0;i<height;i++){
    	grid.push([]);
    	for(let t=0;t<width;t++){
    		grid[i].push(false);
    	}
    }
    console.log(grid);
    final.editorInfo.immutableGrid = grid;
    
    var layers = [
        [], // Base layer 
        [], // Roofs
        [], // Team spawns
        [], // FFA spawns
        [], // Control Points
		[], // CTF Flags
		[], // Weapon Spawn Layer
    ];
    for(let i=0;i<layers.length;i++){
        for(let r=0;r<height;r++){
            layers[i].push([]);
            for(let c=0;c<width;c++){
                layers[i][r].push("blank");
            }
        }
    }
    
    for(var r=0;r<height;r++){
        for(var c=0;c<width;c++){
            if(map.map[r][c] == 1){
                layers[0][r][c] = "wall"; // push wall
            }
            else if(map.map[r][c] == 2){
                layers[0][r][c] = "fence"; // push fence
            }
            else if(map.map[r][c] == 3){
                layers[0][r][c] = "ice"; // push ice
            }
            else if(map.map[r][c] == 4){
                layers[0][r][c] = "bounce"; // push bounce
            }
            else if(map.map[r][c] == 5){
                layers[0][r][c] = "blueWall"; // push blue wall
            }
            else if(map.map[r][c] == 6){
                layers[0][r][c] = "redWall"; // push red wall
            }
            else if(map.map[r][c] == 7){
                layers[0][r][c] = "blueWallPale"; // push pale blue wall
            }
            else if(map.map[r][c] == 8){
                layers[0][r][c] = "redWallPale"; // push pale red wall
            }
            else{
                layers[0][r][c] = "base"; // push background
            }
        }
    }
    var keys = {
        "roof_spawns":["roof",1],
        "red_spawns":["redSpawn",2],
        "blue_spawns":["blueSpawn",2],
        "ffa_spawns":["ffaSpawn",3],
        "control_points":["controlPoint",4],
		"red_flag_spawns":["redFlag",5],
		"blue_flag_spawns":["blueFlag",5],
        "power_up_spawns":["weapon",6],
        "force_field_spawns":["forceField",6],
        "portals":["portal1",6]
    }
    for(let k in keys){
        if(map[k] === undefined){
            continue;
        }
        for(let i=0;i<map[k].length;i++){
            let y = (map[k][i][1]-50)/100;
            let x = (map[k][i][0]-50)/100;
            let l = keys[k][1];
            let key = layers[l][y][x];
            let newKey = keys[k][0];
            
            if (k == "control_points"){
            	layers[l][y][x] = "controlPoint";
				final.attributes.push({
					x: x,
					y: y,
					layer: l,
					data:{
						range: map[k][i][2]/100,
						radius: map[k][i][3]/100
					}
				});
            }
            else if (k == "force_field_spawns"){
            	layers[l][y][x] = "forceField";
				final.attributes.push({
					x: x,
					y: y,
					layer: l,
					data:{
						radius: map[k][i][2]/100,
					}
				});
            }            
            else if (k == "portals"){
                // format : [x, y, channel] for rare, [x, y, channel, 1] for fixed, [x, y, channel, 2] for frequent
                layers[l][y][x] = ({ 1: "portalFixed", 2: "portalFrequent" }[map[k][i][3]] ?? "portal") + map[k][i][2];
            }
            else if (k == "power_up_spawns"){
            	if(map[k][i][2]){
            		// This spawn pertains to a specific weapon.
	                layers[l][y][x] = map[k][i][2];
            	}
            	else{
            		// This is a generic weapon spawn.            		
	                layers[l][y][x] = keys[k][0];
            	}
            }
            else{
            	console.log("pushing " + keys[k][0] + " to " + l + ", " + x + ", " + y);
                layers[l][y][x] = keys[k][0];
            }
        }
    }

    final.layers = layers;
    
    return final;
}

function fromTilemapToBlockTanks(tilemap){
	function getAttributes(layer, x, y){
		// helper function
		for(let i=0;i<tilemap.attributes.length;i++){
			let d = tilemap.attributes[i];
			console.log(d);
			if(d.x == x && d.y == y && d.layer == layer){
				return d.data;
			}
		}
		return null;
	}
	var final = {
	    map:[],
	    roof_spawns:[],
	    power_up_spawns:[],
	    red_spawns:[],
	    blue_spawns:[],
	    ffa_spawns:[],
	    control_points:[],
		red_flag_spawns:[],
		blue_flag_spawns:[],
		force_field_spawns:[],
		portals:[]
	};
	let height = tilemap.height;
	let width = tilemap.width;
	for(var i=0;i<height;i++){
	    var newRow = [];
	    for(var t=0;t<width;t++){
	        newRow.push(0);
	    }
	    final.map.push(newRow);
	}
	console.log(tilemap.attributes);
	for(var l=0;l<tilemap.layers.length;l++){
	    for(var i=0;i<height;i++){
	        for(var t=0;t<width;t++){
	            var value = tilemap.layers[l][i][t];
	            // format : [x, y, channel] for rare, [x, y, channel, 1] for fixed, [x, y, channel, 2] for frequent
	            const portal = /^portal(Fixed|Frequent)?(\d)$/.exec(value);
	            if (portal) {
	                const entry = [100*t+50, 100*i+50, Number(portal[2])];
	                if (portal[1]) entry.push(portal[1] === "Fixed" ? 1 : 2);
	                final.portals.push(entry);
	                continue;
	            }
	            switch(value){
	            	case "wall":
		                final.map[i][t] = 1;
		                break;
					case "fence":
						final.map[i][t] = 2;
						break;
					case "ice":
						final.map[i][t] = 3;
						break;
					case "bounce":
						final.map[i][t] = 4;
						break;
					case "blueWall":
						final.map[i][t] = 5;
						break;
					case "redWall":
						final.map[i][t] = 6;
						break;
					case "blueWallPale":
						final.map[i][t] = 7;
						break;
					case "redWallPale":
						final.map[i][t] = 8;
						break;
					case "roof":
		                final.roof_spawns.push([100*t+50,100*i+50]);
		                break;
					case "weapon":
						// Generic weapon spawn
		                final.power_up_spawns.push([100*t+50,100*i+50]);
						break;
					case "rapid":
					case "bomb":
					case "flashbang":
					case "rocket":
					case "grenade":
					case "sniper":
					case "shotgun":
					case "minigun":
					case "bottlebomb":
						// Specific weapon spawn
		                final.power_up_spawns.push([100*t+50,100*i+50, value]);
						break;
					case "blueSpawn":
		                final.blue_spawns.push([100*t+50,100*i+50]);
						break;				
					case "redSpawn":
		                final.red_spawns.push([100*t+50,100*i+50]);
						break;						
					case "ffaSpawn":
		                final.ffa_spawns.push([100*t+50,100*i+50]);
						break;
					case "forceField":
						var attributes = getAttributes(l, t, i);
						// format : [x, y, radius]
		                final.force_field_spawns.push([100*t+50,100*i+50, attributes.radius*100]);
						break;
					case "controlPoint":
						var attributes = getAttributes(l, t, i);
						// format : [x, y, range, radius]
		                final.control_points.push([100*t+50,100*i+50,attributes.range*100, attributes.radius*100]);
						break;
					case "redFlag":
						final.red_flag_spawns.push([100*t+50,100*i+50]);
						break;
					case "blueFlag":
						final.blue_flag_spawns.push([100*t+50,100*i+50]);
						break;
	            }
	        }
	    }
	}
	return final;
}


