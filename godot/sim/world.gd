class_name GameWorld
extends RefCounted
## The whole simulation. It advances in fixed ticks and never touches graphics,
## so it can run headless for tests and AI, and the same seed plus the same
## commands always gives the same game.
##
## Each tick:
##   1. apply queued commands (player and AI actions)
##   2. buildings build, produce, or send their worker out
##   3. idle carriers become workers for buildings that need one
##   4. the dispatcher hands out deliveries (every 3rd tick)
##   5. settlers take a step and act when they arrive
##   6. the headquarters occasionally adds a new carrier

const TICKS_PER_SECOND := 10
const START_CARRIERS := 10
const MAX_SETTLERS := 40
const SPAWN_EVERY := 60

var map: GameMap
var paths: Pathfinder
var territory: Territory
var dispatcher: Dispatcher
var buildings: Array[Building] = []
var settlers: Array[Settler] = []
var occupancy := {}       ## Vector2i -> building id (building cells and their doors)
var reserved_cells := {}  ## Vector2i -> building id (trees, rocks or plots a worker is heading to)
var commands: Array[Dictionary] = []
var messages: Array[String] = []
var dust: Array[Vector2i] = []  ## where buildings just came down, for the view to draw
var stats := {}           ## good -> total produced so far
var tick := 0
var rng := RandomNumberGenerator.new()
var hq_id := -1
var buildings_version := 0


func _init(seed_value: int = 20261212, w: int = 48, h: int = 48) -> void:
	BuildingTypes.load_data()
	rng.seed = seed_value
	map = GameMap.new(w, h)
	map.generate(seed_value)
	var start_cell := map.find_start_cell()
	map.prepare_start(start_cell, rng)
	paths = Pathfinder.new(map)
	territory = Territory.new(w, h)
	dispatcher = Dispatcher.new()
	var hq := _add_building("headquarters", start_cell)
	hq.constructed = true
	hq_id = hq.id
	var goods := BuildingTypes.goods()
	for good in goods:
		hq.stock_out[good] = int(goods[good].get("start", 0))
	territory.claim(start_cell, int(hq.def.get("territory", 9)), 1)
	for i in START_CARRIERS:
		_spawn_settler(hq.door)


func headquarters() -> Building:
	return buildings[hq_id]


func step() -> void:
	tick += 1
	_apply_commands()
	_update_buildings()
	_assign_workers()
	if tick % 3 == 0:
		dispatcher.run(self)
	_update_settlers()
	_spawn_carriers()


# --- Commands ---------------------------------------------------------------

func queue_command(cmd: Dictionary) -> void:
	commands.append(cmd)


func _apply_commands() -> void:
	for cmd in commands:
		match cmd.get("type", ""):
			"place":
				var err := place_building(cmd["building"], cmd["cell"])
				if err != "":
					messages.append(err)
			"demolish":
				var err := Demolish.apply(self, int(cmd["id"]))
				if err != "":
					messages.append(err)
	commands.clear()


## Returns "" when the building can go there, otherwise the reason it can't.
func can_place(type_id: String, cell: Vector2i) -> String:
	var def := BuildingTypes.get_def(type_id)
	if def.is_empty() or not def.get("placeable", true):
		return "Can't build that"
	var door := cell + Vector2i(1, 1)
	for c in [cell, door]:
		if not map.is_grass(c):
			return "Needs flat, dry land"
		if occupancy.has(c) or reserved_cells.has(c):
			return "Something is in the way"
		if map.tree_at(c) > 0 or map.rock_at(c) > 0:
			return "Trees or rocks are in the way"
		if territory.owner_at(c) != 1:
			return "Outside your territory"
	for s in settlers:
		if s.cell == cell or s.to_cell == cell:
			return "Someone is standing there"
	if paths.find(headquarters().door, door) == null:
		return "Settlers can't reach that spot"
	return ""


func place_building(type_id: String, cell: Vector2i) -> String:
	var err := can_place(type_id, cell)
	if err != "":
		return err
	_add_building(type_id, cell)
	return ""


func building_at(c: Vector2i) -> Building:
	if occupancy.has(c):
		return buildings[occupancy[c]]
	return null


func idle_carriers() -> Array[Settler]:
	var out: Array[Settler] = []
	for s in settlers:
		if s.role == "carrier" and s.state == Settler.State.IDLE and not s.is_moving():
			out.append(s)
	return out


func _add_building(type_id: String, cell: Vector2i) -> Building:
	var b := Building.new(buildings.size(), type_id, BuildingTypes.get_def(type_id), cell)
	buildings.append(b)
	occupancy[cell] = b.id
	occupancy[b.door] = b.id
	paths.set_blocked(cell, true)
	buildings_version += 1
	return b


func _spawn_settler(c: Vector2i) -> Settler:
	var s := Settler.new(settlers.size(), c)
	settlers.append(s)
	return s


func _spawn_carriers() -> void:
	if tick % SPAWN_EVERY != 0 or settlers.size() >= MAX_SETTLERS:
		return
	if idle_carriers().size() >= 4:
		return
	_spawn_settler(headquarters().door)


# --- Buildings ----------------------------------------------------------------

func _update_buildings() -> void:
	for b in buildings:
		if b.demolished:
			continue
		if not b.constructed:
			if b.materials_complete():
				b.build_progress += 1
				if b.build_progress >= Building.BUILD_TICKS:
					b.constructed = true
					buildings_version += 1
					messages.append("%s finished" % b.display_name())
			continue
		if b.cooldown > 0:
			b.cooldown -= 1
		match b.kind():
			"convert":
				_run_workshop(b)
			"gather", "plant":
				if b.worker_inside and b.cooldown == 0 and b.total_out() < Building.OUTPUT_CAP:
					_send_worker_out(b)
			"military":
				if b.worker_inside and not b.claimed:
					b.claimed = true
					territory.claim(b.cell, int(b.def.get("territory", 7)), b.player)
					messages.append("%s is manned, your land grows" % b.display_name())


func _run_workshop(b: Building) -> void:
	if not b.worker_inside:
		return
	if b.work_timer > 0:
		b.work_timer -= 1
		if b.work_timer == 0:
			_produce(b, b.def["output"])
		return
	if b.total_out() >= Building.OUTPUT_CAP:
		return
	var inputs: Dictionary = b.def.get("input", {})
	for good in inputs:
		if Building.count(b.stock_in, good) < int(inputs[good]):
			return
	for good in inputs:
		Building.add(b.stock_in, good, -int(inputs[good]))
	b.work_timer = int(b.def.get("work_ticks", 40))


func _produce(b: Building, good: String) -> void:
	Building.add(b.stock_out, good, 1)
	Building.add(stats, good, 1)


func _assign_workers() -> void:
	for b in buildings:
		if not b.needs_worker():
			continue
		var best: Settler = null
		var best_d := INF
		for s in settlers:
			if s.role != "carrier" or s.state != Settler.State.IDLE or s.is_moving():
				continue
			var d := Vector2(s.cell).distance_squared_to(Vector2(b.door))
			if d < best_d:
				best_d = d
				best = s
		if best == null:
			return
		var p: Variant = paths.find(best.cell, b.door)
		if p == null:
			continue
		best.role = String(b.def["worker"])
		best.home = b.id
		best.state = Settler.State.TO_WORKPLACE
		best.set_path(p)
		b.worker_id = best.id


func _send_worker_out(b: Building) -> void:
	var found := _find_work_target(b)
	if found.is_empty():
		b.cooldown = 30
		return
	var s := settlers[b.worker_id]
	b.target_cell = found["cell"]
	reserved_cells[b.target_cell] = b.id
	b.worker_inside = false
	s.cell = b.door
	s.state = Settler.State.TO_RESOURCE
	s.set_path(found["path"])


func _find_work_target(b: Building) -> Dictionary:
	var radius := int(b.def.get("radius", 6))
	var candidates: Array[Vector2i] = []
	for dy in range(-radius, radius + 1):
		for dx in range(-radius, radius + 1):
			if dx * dx + dy * dy > radius * radius:
				continue
			var c := b.cell + Vector2i(dx, dy)
			if not map.in_bounds(c) or occupancy.has(c) or reserved_cells.has(c) or paths.is_blocked(c):
				continue
			if _is_work_target(b, c):
				candidates.append(c)
	if candidates.is_empty():
		return {}
	if b.kind() == "plant":
		# Spread new trees around rather than always next to the door.
		for i in range(candidates.size() - 1, 0, -1):
			var j := rng.randi_range(0, i)
			var tmp := candidates[i]
			candidates[i] = candidates[j]
			candidates[j] = tmp
	else:
		var home := b.cell
		candidates.sort_custom(func(p: Vector2i, q: Vector2i) -> bool:
			return (p - home).length_squared() < (q - home).length_squared())
	for i in mini(candidates.size(), 6):
		var p: Variant = paths.find(b.door, candidates[i])
		if p != null:
			return {"cell": candidates[i], "path": p}
	return {}


func _is_work_target(b: Building, c: Vector2i) -> bool:
	match b.def.get("resource", ""):
		"tree":
			return map.tree_at(c) > 0
		"rock":
			return map.rock_at(c) > 0
	if b.kind() == "plant":
		return map.is_clear(c) and (c - b.cell).length_squared() >= 4
	return false


# --- Settlers -----------------------------------------------------------------

func _update_settlers() -> void:
	for s in settlers:
		if s.is_moving():
			s.advance()
			if s.is_moving():
				continue
		match s.state:
			Settler.State.TO_PICKUP:
				_pick_up(s)
			Settler.State.TO_DROP:
				_drop(s)
			Settler.State.TO_WORKPLACE:
				s.state = Settler.State.INSIDE
				buildings[s.home].worker_inside = true
			Settler.State.TO_RESOURCE:
				s.state = Settler.State.WORKING
				s.timer = int(buildings[s.home].def.get("work_ticks", 30))
			Settler.State.WORKING:
				s.timer -= 1
				if s.timer <= 0:
					_finish_work(s)
			Settler.State.RETURNING:
				var b := buildings[s.home]
				if s.carrying != "":
					_produce(b, s.carrying)
					s.carrying = ""
				s.state = Settler.State.INSIDE
				b.worker_inside = true
				b.cooldown = int(b.def.get("rest_ticks", 10))


func _pick_up(s: Settler) -> void:
	var src := buildings[s.job_from]
	var dst := buildings[s.job_to]
	var good := s.job_good
	var p: Variant = paths.find(s.cell, dst.door)
	if p == null or Building.count(src.stock_out, good) <= 0:
		Building.add(src.reserved_out, good, -1)
		Building.add(dst.incoming, good, -1)
		_clear_job(s)
		return
	Building.add(src.stock_out, good, -1)
	Building.add(src.reserved_out, good, -1)
	s.carrying = good
	s.state = Settler.State.TO_DROP
	s.set_path(p)


func _drop(s: Settler) -> void:
	var dst := buildings[s.job_to]
	var good := s.job_good
	Building.add(dst.incoming, good, -1)
	if not dst.constructed:
		Building.add(dst.delivered, good, 1)
	elif dst.is_storage():
		Building.add(dst.stock_out, good, 1)
	else:
		Building.add(dst.stock_in, good, 1)
	s.carrying = ""
	_clear_job(s)


func _clear_job(s: Settler) -> void:
	s.job_from = -1
	s.job_to = -1
	s.job_good = ""
	s.state = Settler.State.IDLE


func _finish_work(s: Settler) -> void:
	var b := buildings[s.home]
	var target := b.target_cell
	reserved_cells.erase(target)
	match b.def.get("resource", ""):
		"tree":
			if map.take_tree(target):
				s.carrying = b.def["output"]
		"rock":
			if map.take_rock(target):
				s.carrying = b.def["output"]
	if b.kind() == "plant" and map.is_clear(target) and not occupancy.has(target):
		map.plant_tree(target)
	var p: Variant = paths.find(s.cell, b.door)
	if p == null:
		s.cell = b.door
		var empty: Array[Vector2i] = []
		p = empty
	s.state = Settler.State.RETURNING
	s.set_path(p)
