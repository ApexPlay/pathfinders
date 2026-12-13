class_name Dispatcher
extends RefCounted
## The heart of the economy. Matches goods waiting for pickup with buildings
## that need them, and gives each delivery to the nearest idle carrier.
##   1. Construction sites and workshops that are asking for something come first.
##   2. Anything left sitting in a workshop is taken to the headquarters.

const CARRIERS_TO_TRY := 3

## The world is passed in on each call rather than stored, so the two objects
## don't hold references to each other (which would leak memory).
func run(world: GameWorld) -> void:
	var idle: Array[Settler] = world.idle_carriers()
	if idle.is_empty():
		return
	for b in world.buildings:
		if b.demolished or b.is_storage():
			continue
		var wants := _wants(b)
		for good in wants:
			var n: int = wants[good]
			while n > 0 and not idle.is_empty():
				var src := _nearest_source(world, good, b)
				if src == null or not _assign(world, idle, src, b, good):
					break
				n -= 1
		if idle.is_empty():
			return
	var store := world.headquarters()
	for b in world.buildings:
		if b.is_storage():
			continue
		for good in b.stock_out.keys():
			while b.available_out(good) > 0 and not idle.is_empty():
				if not _assign(world, idle, b, store, good):
					break
		if idle.is_empty():
			return


func _wants(b: Building) -> Dictionary:
	var wants := {}
	if not b.constructed:
		for good in b.cost():
			var m := b.missing_for_construction(good)
			if m > 0:
				wants[good] = m
	elif b.kind() == "convert" and b.worker_id != -1:
		var inputs: Dictionary = b.def.get("input", {})
		for good in inputs:
			var w := Building.INPUT_CAP - Building.count(b.stock_in, good) - Building.count(b.incoming, good)
			if w > 0:
				wants[good] = w
	return wants


func _nearest_source(world: GameWorld, good: String, dest: Building) -> Building:
	var best: Building = null
	var best_d := INF
	for b in world.buildings:
		if b == dest or b.available_out(good) <= 0:
			continue
		var d := Vector2(b.door).distance_squared_to(Vector2(dest.door))
		if d < best_d:
			best_d = d
			best = b
	return best


func _assign(world: GameWorld, idle: Array[Settler], src: Building, dst: Building, good: String) -> bool:
	var order: Array[Settler] = idle.duplicate()
	var target := Vector2(src.door)
	order.sort_custom(func(p: Settler, q: Settler) -> bool:
		return Vector2(p.cell).distance_squared_to(target) < Vector2(q.cell).distance_squared_to(target))
	for i in mini(order.size(), CARRIERS_TO_TRY):
		var s: Settler = order[i]
		var p: Variant = world.paths.find(s.cell, src.door)
		if p == null:
			continue
		Building.add(src.reserved_out, good, 1)
		Building.add(dst.incoming, good, 1)
		s.job_from = src.id
		s.job_to = dst.id
		s.job_good = good
		s.state = Settler.State.TO_PICKUP
		s.set_path(p)
		idle.erase(s)
		return true
	return false
