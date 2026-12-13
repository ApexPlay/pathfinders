class_name Building
extends RefCounted
## One building. It starts as a construction site that waits for its materials,
## then works according to its "kind" in data/buildings.json:
##   storage  - holds goods (the headquarters)
##   gather   - worker walks out to a tree or rock and brings back a good
##   plant    - worker walks out and plants a tree
##   convert  - worker turns inputs into an output inside the building
##   military - a soldier moves in and the land around it is claimed

const BUILD_TICKS := 40
const OUTPUT_CAP := 4
const INPUT_CAP := 4

var id: int
var type_id: String
var def: Dictionary
var cell: Vector2i
var door: Vector2i  ## the cell in front of the building where settlers come and go
var player := 1
var constructed := false
var demolished := false  ## torn down; stays in the list so ids don't move
var build_progress := 0
var delivered := {}     ## construction materials that have arrived
var incoming := {}      ## goods a carrier is currently bringing here
var stock_in := {}      ## inputs waiting to be used
var stock_out := {}     ## finished goods waiting for pickup (the stockpile, for storage)
var reserved_out := {}  ## goods a carrier is already on the way to collect
var worker_id := -1
var worker_inside := false
var work_timer := 0
var cooldown := 0
var target_cell := Vector2i(-1, -1)
var claimed := false


func _init(p_id: int, p_type: String, p_def: Dictionary, p_cell: Vector2i) -> void:
	id = p_id
	type_id = p_type
	def = p_def
	cell = p_cell
	door = p_cell + Vector2i(1, 1)


func kind() -> String:
	return def.get("kind", "")


func display_name() -> String:
	return def.get("name", type_id)


func is_storage() -> bool:
	return kind() == "storage"


func cost() -> Dictionary:
	var out := {}
	var c: Dictionary = def.get("cost", {})
	for good in c:
		out[good] = int(c[good])
	return out


func cost_total() -> int:
	var n := 0
	var c := cost()
	for good in c:
		n += c[good]
	return n


func delivered_total() -> int:
	var n := 0
	for good in delivered:
		n += int(delivered[good])
	return n


func missing_for_construction(good: String) -> int:
	return int(cost().get(good, 0)) - count(delivered, good) - count(incoming, good)


func materials_complete() -> bool:
	var c := cost()
	for good in c:
		if count(delivered, good) < c[good]:
			return false
	return true


func construction_fraction() -> float:
	var total := float(cost_total() + 1)
	var done := float(delivered_total()) + float(build_progress) / BUILD_TICKS
	return clampf(done / total, 0.0, 1.0)


func available_out(good: String) -> int:
	return count(stock_out, good) - count(reserved_out, good)


func total_out() -> int:
	var n := 0
	for good in stock_out:
		n += int(stock_out[good])
	return n


func needs_worker() -> bool:
	return not demolished and constructed and def.has("worker") and worker_id == -1


static func count(d: Dictionary, good: String) -> int:
	return int(d.get(good, 0))


static func add(d: Dictionary, good: String, n: int) -> void:
	d[good] = int(d.get(good, 0)) + n
