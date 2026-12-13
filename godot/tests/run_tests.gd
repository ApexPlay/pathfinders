extends SceneTree
## Headless checks for the simulation. From the project folder run:
##   godot --headless --script res://tests/run_tests.gd
## Exits with the number of failed checks (0 = all good).

var failures := 0


func _init() -> void:
	_test_iso_roundtrip()
	_test_economy()
	_test_determinism()
	_test_demolish()
	print("")
	print("ALL TESTS PASSED" if failures == 0 else "%d CHECK(S) FAILED" % failures)
	quit(failures)


func _check(ok: bool, what: String) -> void:
	print(("  ok    " if ok else "  FAIL  ") + what)
	if not ok:
		failures += 1


func _test_iso_roundtrip() -> void:
	print("Iso coordinates")
	var ok := true
	for y in range(-3, 12):
		for x in range(-3, 12):
			var c := Vector2i(x, y)
			if Iso.to_cell(Iso.to_world(Vector2(c))) != c:
				ok = false
			# A point near the tile edge should still land in the same tile.
			if Iso.to_cell(Iso.to_world(Vector2(c)) + Vector2(20, 4)) != c:
				ok = false
	_check(ok, "cell -> screen -> cell round trip")


func _test_economy() -> void:
	print("Economy (8 minutes of game time)")
	var w := _build_town(20261212)
	var t0 := Time.get_ticks_msec()
	for i in TICKS(8 * 60):
		w.step()
	var ms := Time.get_ticks_msec() - t0
	print("  simulated %d ticks in %d ms" % [w.tick, ms])
	for b in w.buildings:
		print("    %s: built=%s worker=%s in=%s out=%s" % [b.display_name(), b.constructed, b.worker_id, b.stock_in, b.stock_out])
	print("    produced: %s" % [w.stats])
	print("    headquarters stock: %s" % [w.headquarters().stock_out])
	print("    settlers: %d (%d idle carriers)" % [w.settlers.size(), w.idle_carriers().size()])
	var all_built := true
	for b in w.buildings:
		all_built = all_built and b.constructed
	_check(w.buildings.size() == 7, "all six buildings were placed")
	_check(all_built, "every construction site got its materials and was finished")
	_check(int(w.stats.get("log", 0)) >= 10, "woodcutters cut logs")
	_check(int(w.stats.get("plank", 0)) >= 5, "sawmill turned logs into planks")
	_check(int(w.stats.get("stone", 0)) >= 5, "stonecutter cut stone")
	_check(w.territory.owned_count(1) > _hq_territory(), "manned guard tower grew the territory")
	_check(ms < 20000, "simulation is fast enough (%d ms)" % ms)
	var stuck := 0
	for b in w.buildings:
		for good in b.reserved_out:
			if int(b.reserved_out[good]) < 0:
				stuck += 1
		for good in b.incoming:
			if int(b.incoming[good]) < 0:
				stuck += 1
	_check(stuck == 0, "no negative reservations")


func _test_determinism() -> void:
	print("Determinism")
	var a := _build_town(777)
	var b := _build_town(777)
	for i in TICKS(3 * 60):
		a.step()
		b.step()
	_check(a.stats == b.stats and a.map.trees == b.map.trees and a.settlers.size() == b.settlers.size(),
		"same seed and commands give the same game")


func _test_demolish() -> void:
	print("Demolishing")
	var w := _build_town(20261212)
	for i in TICKS(3 * 60):
		w.step()
	var mill: Building = null
	var tower: Building = null
	for b in w.buildings:
		if b.type_id == "sawmill":
			mill = b
		elif b.type_id == "guard_tower":
			tower = b
	var hq := w.headquarters()
	mill.stock_in = {}
	mill.stock_out = {}
	var stone := Building.count(hq.stock_out, "stone")
	w.queue_command(Commands.demolish(mill.id))
	w.step()
	_check(mill.demolished and w.building_at(mill.cell) == null, "the sawmill is gone")
	_check(Building.count(hq.stock_out, "stone") >= stone + 1, "70% of its stone came back")
	var land := w.territory.owned_count(1)
	w.queue_command(Commands.demolish(tower.id))
	w.queue_command(Commands.demolish(w.hq_id))
	for i in TICKS(30):
		w.step()
	_check(tower.demolished and w.territory.owned_count(1) < land, "losing the tower shrinks the land")
	_check(not hq.demolished, "the headquarters stays")


func TICKS(seconds: int) -> int:
	return seconds * GameWorld.TICKS_PER_SECOND


func _hq_territory() -> int:
	var t := Territory.new(48, 48)
	t.claim(Vector2i(24, 24), 9, 1)
	return t.owned_count(1)


## Places a small starter town the way a player would.
func _build_town(seed_value: int) -> GameWorld:
	var w := GameWorld.new(seed_value)
	for type_id in ["woodcutter", "woodcutter", "sawmill", "stonecutter", "forester", "guard_tower"]:
		var spot := _find_spot(w, type_id)
		if spot.x < 0:
			_check(false, "found a spot for %s" % type_id)
			continue
		var err := w.place_building(type_id, spot)
		if err != "":
			_check(false, "placed %s at %s: %s" % [type_id, spot, err])
	return w


func _find_spot(w: GameWorld, type_id: String) -> Vector2i:
	var hq := w.headquarters().cell
	var cells: Array[Vector2i] = []
	for dy in range(-9, 10):
		for dx in range(-9, 10):
			cells.append(hq + Vector2i(dx, dy))
	var far_first := type_id == "guard_tower"
	cells.sort_custom(func(p: Vector2i, q: Vector2i) -> bool:
		var dp := (p - hq).length_squared()
		var dq := (q - hq).length_squared()
		return dp > dq if far_first else dp < dq)
	for c in cells:
		if (c - hq).length_squared() < 9:
			continue
		if w.can_place(type_id, c) != "":
			continue
		if type_id == "woodcutter" and _count(w, c, 5, true) < 4:
			continue
		if type_id == "stonecutter" and _count(w, c, 6, false) < 2:
			continue
		return c
	return Vector2i(-1, -1)


func _count(w: GameWorld, center: Vector2i, r: int, trees: bool) -> int:
	var n := 0
	for dy in range(-r, r + 1):
		for dx in range(-r, r + 1):
			var c := center + Vector2i(dx, dy)
			if not w.map.in_bounds(c):
				continue
			if trees and w.map.tree_at(c) > 0:
				n += 1
			elif not trees and w.map.rock_at(c) > 0:
				n += 1
	return n
