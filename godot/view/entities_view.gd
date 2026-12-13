class_name EntitiesView
extends Node2D
## Draws everything standing on the ground (trees, rocks, buildings, settlers),
## sorted back-to-front so nearer things overlap farther ones.
## It only reads the simulation; it never changes it.

enum Kind { TREE, ROCK, BUILDING, SETTLER }

var world: GameWorld
var alpha := 0.0  ## 0..1 progress between sim ticks, for smooth walking
var hover_cell := Vector2i(-1, -1)
var build_mode := ""
var selected_id := -1
var _time := 0.0


func _process(delta: float) -> void:
	_time += delta
	queue_redraw()


func _draw() -> void:
	if world == null:
		return
	var view := _visible_rect()
	_draw_cursor()
	var items: Array = []
	var map := world.map
	for y in map.height:
		for x in map.width:
			var c := Vector2i(x, y)
			var i := map.index(c)
			if map.trees[i] == 0 and map.rocks[i] == 0:
				continue
			var pos := Iso.to_world(Vector2(c))
			if not view.has_point(pos):
				continue
			items.append([float(x + y), Kind.TREE if map.trees[i] > 0 else Kind.ROCK, c, pos])
	for b in world.buildings:
		var pos := Iso.to_world(Vector2(b.cell))
		if view.has_point(pos):
			items.append([float(b.cell.x + b.cell.y) + 0.2, Kind.BUILDING, b, pos])
	for s in world.settlers:
		if s.state == Settler.State.INSIDE:
			continue
		var vc := s.visual_cell(alpha)
		var pos := Iso.to_world(vc) + _spread(s)
		if view.has_point(pos):
			items.append([vc.x + vc.y + 0.3, Kind.SETTLER, s, pos])
	items.sort_custom(func(p: Array, q: Array) -> bool: return p[0] < q[0])
	for it in items:
		match it[1]:
			Kind.TREE:
				NatureArt.draw_tree(self, it[3], map.tree_at(it[2]), it[2])
			Kind.ROCK:
				NatureArt.draw_rock(self, it[3], map.rock_at(it[2]), it[2])
			Kind.BUILDING:
				BuildingArt.draw_building(self, it[3], it[2], _time, it[2].id == selected_id)
			Kind.SETTLER:
				SettlerArt.draw_settler(self, it[3], it[2], _time)


func _draw_cursor() -> void:
	if not world.map.in_bounds(hover_cell):
		return
	var center := Iso.to_world(Vector2(hover_cell))
	var color := Color(1, 1, 1, 0.5)
	if build_mode != "":
		var ok := world.can_place(build_mode, hover_cell) == ""
		color = Color(0.4, 1, 0.4, 0.9) if ok else Color(1, 0.35, 0.3, 0.9)
		var door := Iso.to_world(Vector2(hover_cell + Vector2i(1, 1)))
		draw_colored_polygon(Iso.diamond(door, 0.6), Color(color, 0.25))
		var radius := int(BuildingTypes.get_def(build_mode).get("radius", 0))
		if radius > 0:
			_draw_radius(hover_cell, radius)
	var pts := Iso.diamond(center)
	pts.append(pts[0])
	draw_polyline(pts, color, 2.0, true)


func _draw_radius(c: Vector2i, radius: int) -> void:
	var pts := PackedVector2Array()
	for i in 33:
		var a := TAU * i / 32.0
		pts.append(Iso.to_world(Vector2(c) + Vector2(cos(a), sin(a)) * radius))
	draw_polyline(pts, Color(1, 1, 1, 0.35), 1.5, true)


## Small fixed offset per settler so a crowd at one door doesn't overlap perfectly.
func _spread(s: Settler) -> Vector2:
	return Vector2(((s.id * 7) % 9 - 4) * 2.0, ((s.id * 5) % 7 - 3) * 1.2)


func _visible_rect() -> Rect2:
	var inv := get_canvas_transform().affine_inverse()
	var r := get_viewport_rect()
	var a := inv * r.position
	var b := inv * r.end
	return Rect2(a, b - a).abs().grow(90.0)
