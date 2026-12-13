class_name Commands
extends RefCounted
## Every player (or AI) action becomes a plain command dictionary that the
## world applies at the start of its next tick. Keeping actions in this form
## is what later makes save games, replays and multiplayer possible.


static func demolish(building_id: int, player: int = 1) -> Dictionary:
	return {"type": "demolish", "id": building_id, "player": player}


static func place(type_id: String, cell: Vector2i, player: int = 1) -> Dictionary:
	return {"type": "place", "building": type_id, "cell": cell, "player": player}
