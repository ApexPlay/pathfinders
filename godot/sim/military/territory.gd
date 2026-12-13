class_name Territory
extends RefCounted
## Who owns each cell. Players can only build inside their own land.
## The headquarters and garrisoned guard towers claim the land around them.

var width: int
var height: int
var owners := PackedByteArray()  ## 0 = nobody, otherwise the player number
var version := 0


func _init(w: int, h: int) -> void:
	width = w
	height = h
	owners.resize(w * h)
	owners.fill(0)


func claim(center: Vector2i, radius: int, player: int) -> void:
	for dy in range(-radius, radius + 1):
		for dx in range(-radius, radius + 1):
			if dx * dx + dy * dy > radius * radius:
				continue
			var c := center + Vector2i(dx, dy)
			if c.x < 0 or c.y < 0 or c.x >= width or c.y >= height:
				continue
			var i := c.y * width + c.x
			if owners[i] == 0:
				owners[i] = player
	version += 1


func clear() -> void:
	owners.fill(0)
	version += 1


func owner_at(c: Vector2i) -> int:
	if c.x < 0 or c.y < 0 or c.x >= width or c.y >= height:
		return 0
	return owners[c.y * width + c.x]


func owned_count(player: int) -> int:
	var n := 0
	for o in owners:
		if o == player:
			n += 1
	return n
