class_name Iso
extends RefCounted
## Converts between grid cells and isometric screen positions (2:1 diamonds).

const TILE_W := 64.0
const TILE_H := 32.0


static func to_world(cell: Vector2) -> Vector2:
	return Vector2((cell.x - cell.y) * TILE_W * 0.5, (cell.x + cell.y) * TILE_H * 0.5)


static func to_cell(p: Vector2) -> Vector2i:
	var fx := p.x / (TILE_W * 0.5)
	var fy := p.y / (TILE_H * 0.5)
	return Vector2i(roundi((fx + fy) * 0.5), roundi((fy - fx) * 0.5))


static func diamond(center: Vector2, scale: float = 1.0) -> PackedVector2Array:
	var hw := TILE_W * 0.5 * scale
	var hh := TILE_H * 0.5 * scale
	return PackedVector2Array([
		center + Vector2(0, -hh), center + Vector2(hw, 0),
		center + Vector2(0, hh), center + Vector2(-hw, 0),
	])
