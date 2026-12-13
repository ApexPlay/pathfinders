class_name SettlerArt
extends RefCounted
## Code-drawn settlers with a walk cycle, role colors and tools.


static func role_color(role: String) -> Color:
	match role:
		"woodcutter":
			return Color(0.24, 0.48, 0.24)
		"forester":
			return Color(0.45, 0.66, 0.3)
		"stonecutter":
			return Color(0.48, 0.5, 0.56)
		"sawyer":
			return Color(0.68, 0.46, 0.2)
		"soldier":
			return Color(0.72, 0.16, 0.14)
	return Color(0.86, 0.76, 0.5)


static func draw_settler(ci: CanvasItem, pos: Vector2, s: Settler, t: float) -> void:
	var moving := s.is_moving()
	var phase := t * 11.0 + s.id * 1.7
	var swing := sin(phase) * 3.0 if moving else 0.0
	var bob := absf(sin(phase)) * 1.3 if moving else 0.0
	NatureArt.ellipse(ci, pos, 6.0, 2.5, Color(0, 0, 0, 0.25))
	var pants := Color(0.3, 0.26, 0.36)
	ci.draw_line(pos + Vector2(-2, -7 - bob), pos + Vector2(-2 + swing, 0), pants, 2.6)
	ci.draw_line(pos + Vector2(2, -7 - bob), pos + Vector2(2 - swing, 0), pants, 2.6)
	var body := pos + Vector2(0, -12.5 - bob)
	NatureArt.ellipse(ci, body, 4.6, 6.2, role_color(s.role))
	var head := pos + Vector2(0, -21.5 - bob)
	ci.draw_circle(head, 3.9, Color(0.94, 0.77, 0.6))
	_draw_hat(ci, head, s.role)
	if s.state == Settler.State.WORKING:
		_draw_tool(ci, body, s.role, t)
	if s.carrying != "":
		GoodsArt.draw_good(ci, head + Vector2(0, -8), s.carrying)


static func _draw_hat(ci: CanvasItem, head: Vector2, role: String) -> void:
	match role:
		"carrier":
			ci.draw_rect(Rect2(head + Vector2(-4, -4.5), Vector2(8, 2.5)), Color(0.55, 0.4, 0.22))
		"woodcutter", "forester":
			ci.draw_colored_polygon(PackedVector2Array([head + Vector2(-5, -2), head + Vector2(0, -8), head + Vector2(5, -2)]), role_color(role).darkened(0.3))
		"stonecutter", "soldier":
			ci.draw_circle(head + Vector2(0, -2), 4.2, Color(0.62, 0.62, 0.66))
			ci.draw_rect(Rect2(head + Vector2(-5, -1), Vector2(10, 1.5)), Color(0.45, 0.45, 0.5))
		"sawyer":
			ci.draw_rect(Rect2(head + Vector2(-4, -5), Vector2(8, 3)), Color(0.4, 0.28, 0.16))


static func _draw_tool(ci: CanvasItem, body: Vector2, role: String, t: float) -> void:
	var angle := -PI * 0.5 + sin(t * 9.0) * 0.9
	var hand := body + Vector2(4, -2)
	var tip := hand + Vector2.from_angle(angle) * 11.0
	ci.draw_line(hand, tip, Color(0.4, 0.26, 0.12), 2.0)
	match role:
		"woodcutter", "stonecutter":
			ci.draw_circle(tip, 2.6, Color(0.7, 0.72, 0.76))
		"forester":
			ci.draw_rect(Rect2(tip + Vector2(-2, -1), Vector2(4, 4)), Color(0.55, 0.55, 0.6))
