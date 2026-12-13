class_name Demolish
extends RefCounted
## Demolishing your own buildings.
##
## A finished building gives back 70% of its materials and of the goods inside
## it (each good rounded down); a construction site gives back everything that
## was delivered. Losing a guard tower shrinks your land, and buildings that
## lose it go too, with no refund.

const REFUND_PERCENT := 70


## Returns "" when you may demolish the building, otherwise the reason you can't.
static func check(world: GameWorld, id: int) -> String:
	if id < 0 or id >= world.buildings.size() or world.buildings[id].demolished:
		return "Nothing to demolish there"
	if world.buildings[id].player != 1:
		return "You can't demolish an enemy building"
	if id == world.hq_id:
		return "You can't demolish your headquarters"
	return ""


static func claims_land(b: Building) -> bool:
	return not b.demolished and b.constructed and b.def.has("territory") \
		and (b.kind() != "military" or b.claimed)


## Your other buildings that would be left outside your land if `id` were demolished.
static func doomed_by(world: GameWorld, id: int) -> Array[Building]:
	var doomed: Array[Building] = []
	if not claims_land(world.buildings[id]):
		return doomed
	var before := _territory_without(world, {})
	var gone := {id: true}
	# A lost building may itself have held land, so look again until nothing new falls.
	var again := true
	while again:
		again = false
		var after := _territory_without(world, gone)
		for b in world.buildings:
			if b.demolished or b.player != 1 or b.id == world.hq_id or gone.has(b.id):
				continue
			for c in [b.cell, b.door]:
				if world.territory.owner_at(c) == 1 and before.owner_at(c) == 1 and after.owner_at(c) != 1:
					gone[b.id] = true
					doomed.append(b)
					again = true
					break
	return doomed


## What demolishing `b` itself gives back, as {good: amount}.
static func refund_for(world: GameWorld, b: Building) -> Dictionary:
	var back := {}
	if not b.constructed:
		for good in b.delivered:
			_give(back, good, int(b.delivered[good]))
		return back
	var cost := b.cost()
	for good in cost:
		_give(back, good, _refund(cost[good]))
	var inside := b.stock_in.duplicate()
	for good in b.stock_out:
		Building.add(inside, good, int(b.stock_out[good]))
	for good in inside:
		_give(back, good, _refund(int(inside[good])))
	if b.worker_id >= 0 and world.settlers[b.worker_id].carrying != "":
		_give(back, world.settlers[b.worker_id].carrying, 1)
	return back


## Player command. Returns "" on success, otherwise the reason it can't be done.
static func apply(world: GameWorld, id: int) -> String:
	var err := check(world, id)
	if err != "":
		return err
	var b := world.buildings[id]
	var doomed := doomed_by(world, id)
	var back := refund_for(world, b)
	var hq := world.headquarters()
	var parts := PackedStringArray()
	for good in back:
		Building.add(hq.stock_out, good, int(back[good]))
		parts.append("+%d %s" % [int(back[good]), BuildingTypes.good_name(good).to_lower()])
	_remove(world, b)
	for other in doomed:
		_remove(world, other)
	_recompute_territory(world)

	var text := "%s demolished" % b.display_name()
	if not parts.is_empty():
		text += ": " + ", ".join(parts)
	if not doomed.is_empty():
		text += ". %d building%s lost with it" % [doomed.size(), "s" if doomed.size() > 1 else ""]
	world.messages.append(text)
	return ""


static func _refund(n: int) -> int:
	@warning_ignore("integer_division")
	return n * REFUND_PERCENT / 100


static func _give(back: Dictionary, good: String, n: int) -> void:
	if n > 0:
		Building.add(back, good, n)


## Who would own each cell if the buildings in `gone` were not there.
static func _territory_without(world: GameWorld, gone: Dictionary) -> Territory:
	var t := Territory.new(world.territory.width, world.territory.height)
	for b in world.buildings:
		if not gone.has(b.id) and claims_land(b):
			t.claim(b.cell, int(b.def["territory"]), b.player)
	return t


static func _recompute_territory(world: GameWorld) -> void:
	world.territory.clear()
	for b in world.buildings:
		if claims_land(b):
			world.territory.claim(b.cell, int(b.def["territory"]), b.player)


## Takes a building out of the game. It keeps its slot, since ids are array positions.
static func _remove(world: GameWorld, b: Building) -> void:
	_cancel_deliveries(world, b)
	_release_worker(world, b)
	b.demolished = true
	b.constructed = false
	b.claimed = false
	b.delivered = {}
	b.incoming = {}
	b.stock_in = {}
	b.stock_out = {}
	b.reserved_out = {}
	for c in [b.cell, b.door]:
		if world.occupancy.get(c, -1) == b.id:
			world.occupancy.erase(c)
	world.paths.set_blocked(b.cell, false)
	world.dust.append(b.cell)
	world.buildings_version += 1


static func _cancel_deliveries(world: GameWorld, b: Building) -> void:
	for s in world.settlers:
		if s.state != Settler.State.TO_PICKUP and s.state != Settler.State.TO_DROP:
			continue
		# Once something is picked up, the carrier still delivers it elsewhere.
		var from_here: bool = s.job_from == b.id and s.state == Settler.State.TO_PICKUP
		var to_here: bool = s.job_to == b.id
		if not from_here and not to_here:
			continue
		if s.state == Settler.State.TO_PICKUP:
			Building.add(world.buildings[s.job_from].reserved_out, s.job_good, -1)
			Building.add(world.buildings[s.job_to].incoming, s.job_good, -1)
		else:
			Building.add(world.headquarters().stock_out, s.carrying, 1)
			Building.add(b.incoming, s.job_good, -1)
			s.carrying = ""
		s.stop()
		world._clear_job(s)


## The building's worker goes back to being a carrier, where they stand.
static func _release_worker(world: GameWorld, b: Building) -> void:
	if b.worker_id >= 0:
		var s := world.settlers[b.worker_id]
		if world.reserved_cells.get(b.target_cell, -1) == b.id:
			world.reserved_cells.erase(b.target_cell)
		s.role = "carrier"
		s.home = -1
		s.carrying = ""
		s.timer = 0
		s.state = Settler.State.IDLE
		s.stop()
	b.worker_id = -1
	b.worker_inside = false
