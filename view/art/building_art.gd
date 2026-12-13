class_name BuildingArt
extends RefCounted
## Code-drawn isometric buildings and construction sites.


static func style(type_id: String) -> Dictionary:
	match type_id:
		"headquarters":
			return {"hw": 30.0, "h": 26.0, "roof": 22.0, "wall": Color(0.84, 0.8, 0.72), "roof_col": Color(0.72, 0.22, 0.18)}
		"woodcutter":
			return {"hw": 22.0, "h": 16.0, "roof": 15.0, "wall": Color(0.6, 0.42, 0.25), "roof_col": Color(0.42, 0.52, 0.26)}
		"forester":
			return {"hw": 20.0, "h": 15.0, "roof": 15.0, "wall": Color(0.64, 0.48, 0.3), "roof_col": Color(0.24, 0.56, 0.3)}
		"stonecutter":
			return {"hw": 22.0, "h": 16.0, "roof": 14.0, "wall": Color(0.64, 0.64, 0.64), "roof_col": Color(0.34, 0.36, 0.44)}
		"sawmill":
			return {"hw": 26.0, "h": 18.0, "roof": 18.0, "wall": Color(0.68, 0.52, 0.32), "roof_col": Color(0.62, 0.3, 0.18)}
		"guard_tower":
			return {"hw": 15.0, "h": 42.0, "roof": 0.0, "wall": Color(0.72, 0.7, 0.66), "roof_col": Color(0.5, 0.5, 0.5)}
	return {"hw": 22.0, "h": 16.0, "roof": 14.0, "wall": Color(0.7, 0.6, 0.5), "roof_col": Color(0.5, 0.3, 0.3)}


static func draw_building(ci: CanvasItem, pos: Vector2, b: Building, t: float, selected: bool) -> void:
	var st := style(b.type_id)
	var hw: float = st["hw"]
	var hh := hw * 0.5
	if selected:
		ci.draw_polyline(_closed(Iso.diamond(pos, hw / 28.0)), Color(1, 0.9, 0.3), 2.5)
	if not b.constructed:
		_draw_site(ci, pos, b, st)
		return
	NatureArt.ellipse(ci, pos + Vector2(5, 2), hw + 6.0, hh + 3.0, Color(0, 0, 0, 0.22))
	var height: float = st["h"]
	var top := box(ci, pos, hw, hh, height, st["wall"], st["roof_col"], st["roof"])
	_draw_door(ci, pos, hw, hh, height)
	match b.type_id:
		"headquarters":
			_flag(ci, top, Color(0.85, 0.2, 0.15), t)
		"woodcutter":
			for k in 3:
				GoodsArt.draw_good(ci, pos + Vector2(-hw - 2, 2 - k * 4), "log")
		"forester":
			ci.draw_line(pos + Vector2(-hw - 4, 4), pos + Vector2(-hw - 4, -6), Color(0.4, 0.26, 0.12), 2.0)
			ci.draw_circle(pos + Vector2(-hw - 4, -9), 5.0, Color(0.36, 0.62, 0.28))
		"stonecutter":
			for k in 3:
				GoodsArt.draw_good(ci, pos + Vector2(-hw - 4 + k * 5, 3 - (k % 2) * 4), "stone")
		"sawmill":
			_saw(ci, pos + Vector2(-hw * 0.5, -height * 0.55 + hh * 0.5), b.work_timer > 0, t)
		"guard_tower":
			_crenellations(ci, pos, hw, hh, height)
			if b.claimed:
				_flag(ci, top, Color(0.85, 0.2, 0.15), t)
	_draw_output(ci, pos, hw, hh, b)


## Draws a box with walls and a pyramid roof. Returns the top point of the roof.
static func box(ci: CanvasItem, base: Vector2, hw: float, hh: float, height: float, wall: Color, roof: Color, roof_h: float) -> Vector2:
	var t := base + Vector2(0, -hh)
	var r := base + Vector2(hw, 0)
	var bt := base + Vector2(0, hh)
	var l := base + Vector2(-hw, 0)
	var up := Vector2(0, -height)
	ci.draw_colored_polygon(PackedVector2Array([l, bt, bt + up, l + up]), wall.darkened(0.25))
	ci.draw_colored_polygon(PackedVector2Array([bt, r, r + up, bt + up]), wall)
	if roof_h <= 0.0:
		ci.draw_colored_polygon(PackedVector2Array([l + up, t + up, r + up, bt + up]), wall.lightened(0.15))
		return t + up
	var apex := base + up + Vector2(0, -roof_h)
	ci.draw_colored_polygon(PackedVector2Array([l + up, t + up, apex]), roof.darkened(0.1))
	ci.draw_colored_polygon(PackedVector2Array([t + up, r + up, apex]), roof.lightened(0.12))
	ci.draw_colored_polygon(PackedVector2Array([l + up, apex, bt + up]), roof.darkened(0.22))
	ci.draw_colored_polygon(PackedVector2Array([bt + up, apex, r + up]), roof)
	ci.draw_polyline(PackedVector2Array([l + up, bt + up, r + up]), roof.darkened(0.45), 1.5)
	return apex


static func _draw_door(ci: CanvasItem, pos: Vector2, hw: float, hh: float, height: float) -> void:
	var bt := pos + Vector2(0, hh)
	var r := pos + Vector2(hw, 0)
	var d0 := bt.lerp(r, 0.18)
	var d1 := bt.lerp(r, 0.42)
	var door_h := minf(11.0, height * 0.65)
	ci.draw_colored_polygon(PackedVector2Array([d0, d1, d1 + Vector2(0, -door_h), d0 + Vector2(0, -door_h)]), Color(0.28, 0.18, 0.1))
	var l := pos + Vector2(-hw, 0)
	var w0 := l.lerp(bt, 0.35) + Vector2(0, -height * 0.45)
	var w1 := l.lerp(bt, 0.6) + Vector2(0, -height * 0.45)
	ci.draw_colored_polygon(PackedVector2Array([w0, w1, w1 + Vector2(0, -5), w0 + Vector2(0, -5)]), Color(0.95, 0.85, 0.5, 0.8))


static func _flag(ci: CanvasItem, top: Vector2, color: Color, t: float) -> void:
	var pole_top := top + Vector2(0, -18)
	ci.draw_line(top, pole_top, Color(0.3, 0.2, 0.12), 2.0)
	var pts := PackedVector2Array()
	for i in 5:
		var x := i * 3.5
		pts.append(pole_top + Vector2(x, sin(t * 5.0 + i * 0.8) * 1.5))
	for i in range(4, -1, -1):
		var x := i * 3.5
		pts.append(pole_top + Vector2(x, 8 + sin(t * 5.0 + i * 0.8) * 1.5))
	ci.draw_colored_polygon(pts, color)


static func _saw(ci: CanvasItem, center: Vector2, spinning: bool, t: float) -> void:
	ci.draw_circle(center, 6.0, Color(0.72, 0.74, 0.78))
	var a0 := t * 12.0 if spinning else 0.0
	for k in 8:
		var a := a0 + TAU * k / 8.0
		ci.draw_line(center + Vector2.from_angle(a) * 5.0, center + Vector2.from_angle(a + 0.3) * 8.0, Color(0.55, 0.57, 0.6), 1.5)
	ci.draw_circle(center, 1.8, Color(0.3, 0.3, 0.3))


static func _crenellations(ci: CanvasItem, pos: Vector2, hw: float, hh: float, height: float) -> void:
	var up := Vector2(0, -height)
	var l := pos + Vector2(-hw, 0) + up
	var bt := pos + Vector2(0, hh) + up
	var r := pos + Vector2(hw, 0) + up
	for k in 3:
		var a := l.lerp(bt, k / 2.5)
		ci.draw_rect(Rect2(a + Vector2(-2, -6), Vector2(4, 6)), Color(0.6, 0.58, 0.54))
		var b := bt.lerp(r, k / 2.5)
		ci.draw_rect(Rect2(b + Vector2(-2, -6), Vector2(4, 6)), Color(0.78, 0.76, 0.72))


static func _draw_output(ci: CanvasItem, pos: Vector2, hw: float, hh: float, b: Building) -> void:
	if b.is_storage():
		return
	var i := 0
	for good in b.stock_out:
		for k in mini(int(b.stock_out[good]), 4):
			GoodsArt.draw_good(ci, pos + Vector2(hw * 0.55 + 4, hh + 2 - i * 4), good)
			i += 1


static func _draw_site(ci: CanvasItem, pos: Vector2, b: Building, st: Dictionary) -> void:
	var hw: float = st["hw"]
	var hh := hw * 0.5
	var frac := b.construction_fraction()
	ci.draw_colored_polygon(Iso.diamond(pos, hw / 32.0 * 1.1), Color(0.72, 0.6, 0.42))
	ci.draw_polyline(_closed(Iso.diamond(pos, hw / 32.0 * 1.1)), Color(0.5, 0.38, 0.24), 1.5)
	var height: float = st["h"]
	if frac > 0.05:
		var wall: Color = st["wall"]
		box(ci, pos, hw * 0.9, hh * 0.9, height * frac, wall, wall, 0.0)
	var post := Color(0.45, 0.3, 0.16)
	for corner in [Vector2(-hw, 0), Vector2(0, hh), Vector2(hw, 0), Vector2(0, -hh)]:
		var c: Vector2 = pos + corner * 0.9
		ci.draw_line(c, c + Vector2(0, -height - 4), post, 2.0)
	var i := 0
	for good in b.delivered:
		for k in mini(int(b.delivered[good]), 4):
			GoodsArt.draw_good(ci, pos + Vector2(-hw - 6, hh - i * 4), good)
			i += 1
	var bar := Rect2(pos + Vector2(-18, -height - 14), Vector2(36, 5))
	ci.draw_rect(bar, Color(0, 0, 0, 0.55))
	ci.draw_rect(Rect2(bar.position, Vector2(bar.size.x * frac, bar.size.y)), Color(0.4, 0.85, 0.35))


static func _closed(pts: PackedVector2Array) -> PackedVector2Array:
	var out := pts.duplicate()
	out.append(pts[0])
	return out
