class_name GameMap
extends RefCounted
## The ground: terrain type per cell, plus trees and rocks. Pure data, no drawing.

enum Terrain { GRASS, WATER, MOUNTAIN }

const NEIGHBORS: Array[Vector2i] = [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]
const TREE_LOGS := 2   ## logs one full-grown tree gives
const ROCK_STONE := 4  ## stone one rock pile gives

var width: int
var height: int
var terrain := PackedByteArray()
var trees := PackedByteArray()  ## logs left in the tree on this cell, 0 = no tree
var rocks := PackedByteArray()  ## stone left on this cell, 0 = no rock
var version := 0                ## bumps whenever trees or rocks change


func _init(w: int, h: int) -> void:
	width = w
	height = h
	terrain.resize(w * h)
	trees.resize(w * h)
	rocks.resize(w * h)
	terrain.fill(Terrain.GRASS)
	trees.fill(0)
	rocks.fill(0)


func in_bounds(c: Vector2i) -> bool:
	return c.x >= 0 and c.y >= 0 and c.x < width and c.y < height


func index(c: Vector2i) -> int:
	return c.y * width + c.x


func terrain_at(c: Vector2i) -> int:
	return terrain[index(c)]


func is_grass(c: Vector2i) -> bool:
	return in_bounds(c) and terrain[index(c)] == Terrain.GRASS


func tree_at(c: Vector2i) -> int:
	return trees[index(c)]


func rock_at(c: Vector2i) -> int:
	return rocks[index(c)]


func is_clear(c: Vector2i) -> bool:
	return is_grass(c) and trees[index(c)] == 0 and rocks[index(c)] == 0


func take_tree(c: Vector2i) -> bool:
	var i := index(c)
	if trees[i] == 0:
		return false
	trees[i] -= 1
	version += 1
	return true


func take_rock(c: Vector2i) -> bool:
	var i := index(c)
	if rocks[i] == 0:
		return false
	rocks[i] -= 1
	version += 1
	return true


func plant_tree(c: Vector2i) -> void:
	trees[index(c)] = TREE_LOGS
	version += 1


## Builds an island with lakes, mountains, forests and rock fields from a seed.
func generate(seed_value: int) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value
	var height_noise := FastNoiseLite.new()
	height_noise.seed = seed_value
	height_noise.frequency = 0.07
	var forest_noise := FastNoiseLite.new()
	forest_noise.seed = seed_value + 101
	forest_noise.frequency = 0.12
	var center := Vector2(width, height) * 0.5
	for y in height:
		for x in width:
			var i := y * width + x
			var h := height_noise.get_noise_2d(x, y)
			# Sink the edges into the sea so the land reads as an island.
			var edge := Vector2(x, y).distance_to(center) / (width * 0.5)
			h -= maxf(0.0, edge - 0.72) * 1.8
			if h < -0.32:
				terrain[i] = Terrain.WATER
			elif h > 0.36:
				terrain[i] = Terrain.MOUNTAIN
			else:
				terrain[i] = Terrain.GRASS
				if forest_noise.get_noise_2d(x, y) > 0.12 and rng.randf() < 0.75:
					trees[i] = TREE_LOGS
	for y in height:
		for x in width:
			var c := Vector2i(x, y)
			var i := index(c)
			if terrain[i] != Terrain.GRASS or trees[i] > 0:
				continue
			if _touches(c, Terrain.MOUNTAIN) and rng.randf() < 0.45:
				rocks[i] = ROCK_STONE
	version += 1


## Picks a roomy, central patch of grass for the headquarters.
func find_start_cell() -> Vector2i:
	var mid := Vector2i(width / 2, height / 2)
	var best := mid
	var best_score := -1000
	for y in range(mid.y - 10, mid.y + 11, 2):
		for x in range(mid.x - 10, mid.x + 11, 2):
			var c := Vector2i(x, y)
			if not in_bounds(c):
				continue
			var score := 0
			for dy in range(-5, 6):
				for dx in range(-5, 6):
					if is_grass(c + Vector2i(dx, dy)):
						score += 1
			score -= absi(x - mid.x) + absi(y - mid.y)
			if score > best_score:
				best_score = score
				best = c
	return best


## Clears a spot for the headquarters and makes sure wood and stone are close by.
func prepare_start(center: Vector2i, rng: RandomNumberGenerator) -> void:
	for dy in range(-3, 4):
		for dx in range(-3, 4):
			var c := center + Vector2i(dx, dy)
			if in_bounds(c) and absi(dx) + absi(dy) <= 4:
				var i := index(c)
				terrain[i] = Terrain.GRASS
				trees[i] = 0
				rocks[i] = 0
	if _count_near(center, 9, true) < 14:
		_scatter(center, center + Vector2i(6, -3), 3, true, rng)
	if _count_near(center, 9, false) < 4:
		_scatter(center, center + Vector2i(-5, 5), 2, false, rng)
	version += 1


func _touches(c: Vector2i, t: int) -> bool:
	for d in NEIGHBORS:
		var n := c + d
		if in_bounds(n) and terrain[index(n)] == t:
			return true
	return false


func _count_near(center: Vector2i, radius: int, want_trees: bool) -> int:
	var n := 0
	for dy in range(-radius, radius + 1):
		for dx in range(-radius, radius + 1):
			var c := center + Vector2i(dx, dy)
			if not in_bounds(c):
				continue
			if want_trees and trees[index(c)] > 0:
				n += 1
			elif not want_trees and rocks[index(c)] > 0:
				n += 1
	return n


func _scatter(home: Vector2i, at: Vector2i, radius: int, put_trees: bool, rng: RandomNumberGenerator) -> void:
	for dy in range(-radius, radius + 1):
		for dx in range(-radius, radius + 1):
			var c := at + Vector2i(dx, dy)
			if not is_clear(c) or absi(c.x - home.x) + absi(c.y - home.y) <= 4:
				continue
			if rng.randf() < 0.7:
				if put_trees:
					trees[index(c)] = TREE_LOGS
				else:
					rocks[index(c)] = ROCK_STONE
