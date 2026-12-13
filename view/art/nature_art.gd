class_name NatureArt
extends RefCounted
## Code-drawn trees and rocks. Replace these functions with sprites later
## without touching anything else.


static func hash01(c: Vector2i, salt: int = 0) -> float:
	var h := (c.x * 73856093) ^ (c.y * 19349663) ^ (salt * 83492791)
	return float(absi(h) % 1000) / 1000.0


static func ellipse(ci: CanvasItem, center: Vector2, rx: float, ry: float, color: Color) -> void:
	var pts := PackedVector2Array()
	for i in 16:
		var a := TAU * i / 16.0
		pts.append(center + Vector2(cos(a) * rx, sin(a) * ry))
	ci.draw_colored_polygon(pts, color)


static func draw_tree(ci: CanvasItem, pos: Vector2, logs: int, c: Vector2i) -> void:
	var s := 0.7 + 0.18 * logs + hash01(c) * 0.25
	var base := pos + Vector2(hash01(c, 1) * 12.0 - 6.0, hash01(c, 2) * 6.0 - 3.0)
	ellipse(ci, base + Vector2(3, 1), 10.0 * s, 4.0 * s, Color(0, 0, 0, 0.22))
	ci.draw_rect(Rect2(base + Vector2(-1.6 * s, -12.0 * s), Vector2(3.2 * s, 12.0 * s)), Color(0.38, 0.25, 0.14))
	var tint := hash01(c, 3) * 0.08
	var dark := Color(0.14 + tint, 0.34 + tint, 0.16)
	var mid := Color(0.2 + tint, 0.47 + tint, 0.2)
	var light := Color(0.34 + tint, 0.6 + tint, 0.28)
	if hash01(c, 4) < 0.45:
		# Conifer: three stacked triangles.
		for k in 3:
			var w := (10.0 - k * 2.6) * s
			var y0 := base.y - (8.0 + k * 7.0) * s
			var tip := Vector2(base.x, y0 - 12.0 * s)
			ci.draw_colored_polygon(PackedVector2Array([Vector2(base.x - w, y0), tip, Vector2(base.x, y0 + 2.0 * s)]), dark)
			ci.draw_colored_polygon(PackedVector2Array([Vector2(base.x, y0 + 2.0 * s), tip, Vector2(base.x + w, y0)]), mid)
	else:
		# Leafy tree: a few overlapping blobs.
		var top := base + Vector2(0, -21.0 * s)
		ci.draw_circle(top + Vector2(-5.0 * s, 4.0 * s), 7.5 * s, dark)
		ci.draw_circle(top + Vector2(5.0 * s, 3.0 * s), 7.5 * s, dark)
		ci.draw_circle(top, 8.5 * s, mid)
		ci.draw_circle(top + Vector2(-2.5 * s, -3.5 * s), 4.5 * s, light)


static func draw_rock(ci: CanvasItem, pos: Vector2, amount: int, c: Vector2i) -> void:
	ellipse(ci, pos + Vector2(1, 3), 15.0, 6.0, Color(0, 0, 0, 0.2))
	var offsets := [Vector2(-7, 0), Vector2(6, 1), Vector2(-1, -6), Vector2(3, 5)]
	for k in mini(amount, offsets.size()):
		var p: Vector2 = pos + offsets[k]
		var r := 5.5 + hash01(c, k + 5) * 3.5
		ci.draw_colored_polygon(PackedVector2Array([
			p + Vector2(-r, 0), p + Vector2(-r * 0.6, -r * 0.9), p + Vector2(r * 0.5, -r),
			p + Vector2(r, -r * 0.2), p + Vector2(r * 0.7, r * 0.5), p + Vector2(-r * 0.5, r * 0.5),
		]), Color(0.52, 0.52, 0.55))
		ci.draw_colored_polygon(PackedVector2Array([
			p + Vector2(-r * 0.6, -r * 0.9), p + Vector2(r * 0.5, -r),
			p + Vector2(r * 0.2, -r * 0.3), p + Vector2(-r * 0.4, -r * 0.4),
		]), Color(0.72, 0.72, 0.74))
