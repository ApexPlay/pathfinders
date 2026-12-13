class_name MapView
extends Node2D
## Draws the ground: grass, water, mountains and the territory border.
## Only redraws when the territory changes.

const GRASS := Color(0.44, 0.63, 0.3)
const WATER := Color(0.2, 0.42, 0.66)
const SHORE := Color(0.5, 0.68, 0.76)
const MOUNTAIN := Color(0.5, 0.47, 0.42)
const BORDER := Color(0.86, 0.18, 0.14)

var world: GameWorld
var _drawn_version := -1


func _process(_delta: float) -> void:
	if world != null and world.territory.version != _drawn_version:
		_drawn_version = world.territory.version
		queue_redraw()


func _draw() -> void:
	if world == null:
		return
	var map := world.map
	# Walk the diagonals back-to-front so mountain peaks overlap correctly.
	for d in range(map.width + map.height - 1):
		for x in range(maxi(0, d - map.height + 1), mini(map.width, d + 1)):
			_draw_cell(map, Vector2i(x, d - x))
	for y in map.height:
		for x in map.width:
			_draw_border(Vector2i(x, y))


func _draw_cell(map: GameMap, c: Vector2i) -> void:
	var center := Iso.to_world(Vector2(c))
	var shade := NatureArt.hash01(c, 9) * 0.07 - 0.035
	match map.terrain_at(c):
		GameMap.Terrain.WATER:
			var col := WATER
			if _near_land(map, c):
				col = col.lerp(SHORE, 0.45)
			draw_colored_polygon(Iso.diamond(center, 1.02), _shift(col, shade))
		GameMap.Terrain.MOUNTAIN:
			draw_colored_polygon(Iso.diamond(center, 1.02), _shift(MOUNTAIN, shade))
			var peak_h := 22.0 + NatureArt.hash01(c, 7) * 16.0
			var apex := center + Vector2(NatureArt.hash01(c, 8) * 8.0 - 4.0, -peak_h)
			var left := center + Vector2(-30, 3)
			var right := center + Vector2(30, 3)
			var front := center + Vector2(0, 12)
			draw_colored_polygon(PackedVector2Array([left, apex, front]), _shift(MOUNTAIN, -0.1))
			draw_colored_polygon(PackedVector2Array([front, apex, right]), _shift(MOUNTAIN, 0.06))
			if peak_h > 30.0:
				var s := 0.3
				draw_colored_polygon(PackedVector2Array([apex.lerp(left, s), apex, apex.lerp(right, s), apex.lerp(front, s)]), Color(0.93, 0.94, 0.96))
		_:
			draw_colored_polygon(Iso.diamond(center, 1.02), _shift(GRASS, shade))
			if world.territory.owner_at(c) == 1:
				draw_colored_polygon(Iso.diamond(center, 1.0), Color(1, 0.95, 0.8, 0.05))


func _draw_border(c: Vector2i) -> void:
	var who := world.territory.owner_at(c)
	if who == 0:
		return
	var center := Iso.to_world(Vector2(c))
	var top := center + Vector2(0, -Iso.TILE_H * 0.5)
	var right := center + Vector2(Iso.TILE_W * 0.5, 0)
	var bottom := center + Vector2(0, Iso.TILE_H * 0.5)
	var left := center + Vector2(-Iso.TILE_W * 0.5, 0)
	var edges := [
		[Vector2i(-1, 0), left, top], [Vector2i(0, -1), top, right],
		[Vector2i(1, 0), right, bottom], [Vector2i(0, 1), bottom, left],
	]
	for e in edges:
		if world.territory.owner_at(c + e[0]) == who:
			continue
		var a: Vector2 = e[1]
		var b: Vector2 = e[2]
		draw_line(a, b, Color(BORDER, 0.5), 2.0, true)
		var mid := a.lerp(b, 0.5)
		draw_circle(mid + Vector2(0, -1), 3.2, Color(0.25, 0.1, 0.08))
		draw_circle(mid + Vector2(0, -2), 2.4, BORDER)


func _near_land(map: GameMap, c: Vector2i) -> bool:
	for d in GameMap.NEIGHBORS:
		if map.is_grass(c + d):
			return true
	return false


func _shift(col: Color, amount: float) -> Color:
	return Color(col.r + amount, col.g + amount, col.b + amount, col.a)
