class_name Pathfinder
extends RefCounted
## A* over the map grid. Water, mountains and buildings are blocked;
## trees and rocks can be walked through, as in Settlers 3 there are no roads.

var grid := AStarGrid2D.new()


func _init(map: GameMap) -> void:
	grid.region = Rect2i(0, 0, map.width, map.height)
	grid.cell_size = Vector2(1, 1)
	grid.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	grid.default_compute_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	grid.default_estimate_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	grid.update()
	for y in map.height:
		for x in map.width:
			var c := Vector2i(x, y)
			if not map.is_grass(c):
				grid.set_point_solid(c, true)


func set_blocked(c: Vector2i, blocked: bool) -> void:
	grid.set_point_solid(c, blocked)


func is_blocked(c: Vector2i) -> bool:
	return grid.is_point_solid(c)


## Cells to walk through (not including `from`), or null when there is no way there.
func find(from: Vector2i, to: Vector2i) -> Variant:
	var empty: Array[Vector2i] = []
	if from == to:
		return empty
	if grid.is_point_solid(from) or grid.is_point_solid(to):
		return null
	var p: Array[Vector2i] = grid.get_id_path(from, to)
	if p.is_empty():
		return null
	p.remove_at(0)
	return p
