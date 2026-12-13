class_name GoodsArt
extends RefCounted
## Small icons for goods, used for carried items and stockpiles.


static func draw_good(ci: CanvasItem, pos: Vector2, good: String) -> void:
	match good:
		"log":
			ci.draw_rect(Rect2(pos + Vector2(-7, -2.5), Vector2(14, 5)), Color(0.45, 0.29, 0.14))
			ci.draw_circle(pos + Vector2(7, 0), 2.6, Color(0.82, 0.66, 0.42))
		"plank":
			ci.draw_rect(Rect2(pos + Vector2(-8, -1.8), Vector2(16, 3.6)), Color(0.88, 0.72, 0.46))
			ci.draw_rect(Rect2(pos + Vector2(-8, -1.8), Vector2(16, 3.6)), Color(0.55, 0.4, 0.22), false, 1.0)
		"stone":
			ci.draw_circle(pos, 3.8, Color(0.58, 0.58, 0.6))
			ci.draw_circle(pos + Vector2(-1.2, -1.2), 1.6, Color(0.78, 0.78, 0.8))
		_:
			ci.draw_circle(pos, 3.0, Color.WHITE)
