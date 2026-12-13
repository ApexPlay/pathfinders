class_name BuildingTypes
extends RefCounted
## Loads building and goods definitions from data/*.json.
## Adding a building is mostly a matter of adding an entry to buildings.json.

static var _defs: Dictionary = {}
static var _goods: Dictionary = {}


static func load_data() -> void:
	if not _defs.is_empty():
		return
	_defs = _read("res://data/buildings.json")
	_goods = _read("res://data/goods.json")


static func get_def(type_id: String) -> Dictionary:
	load_data()
	return _defs.get(type_id, {})


static func all_ids() -> Array:
	load_data()
	return _defs.keys()


static func goods() -> Dictionary:
	load_data()
	return _goods


static func good_name(good: String) -> String:
	load_data()
	return _goods.get(good, {}).get("name", good)


static func _read(path: String) -> Dictionary:
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		push_error("Cannot open %s" % path)
		return {}
	var parsed: Variant = JSON.parse_string(f.get_as_text())
	if typeof(parsed) != TYPE_DICTIONARY:
		push_error("Bad JSON in %s" % path)
		return {}
	return parsed
