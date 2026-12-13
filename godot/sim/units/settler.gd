class_name Settler
extends RefCounted
## One settler. Carriers move goods; workers belong to a building.
## Movement is one grid step every STEP_TICKS ticks; the view smooths it out.

enum State {
	IDLE,          ## carrier with nothing to do
	TO_PICKUP,     ## carrier walking to collect a good
	TO_DROP,       ## carrier walking to deliver a good
	TO_WORKPLACE,  ## new worker walking to their building
	INSIDE,        ## worker inside their building (not drawn)
	TO_RESOURCE,   ## worker walking to a tree, rock or planting spot
	WORKING,       ## worker chopping, cutting or planting
	RETURNING,     ## worker walking home
}

const STEP_TICKS := 3

var id: int
var role := "carrier"
var state := State.IDLE
var cell: Vector2i
var from_cell: Vector2i
var to_cell: Vector2i
var step_t := 0
var path: Array[Vector2i] = []
var carrying := ""
var job_from := -1
var job_to := -1
var job_good := ""
var home := -1
var timer := 0


func _init(p_id: int, p_cell: Vector2i) -> void:
	id = p_id
	cell = p_cell
	from_cell = p_cell
	to_cell = p_cell


func set_path(p: Array[Vector2i]) -> void:
	path.assign(p)
	step_t = 0
	from_cell = cell
	to_cell = cell if path.is_empty() else path[0]


## Halts where the settler stands.
func stop() -> void:
	path.clear()
	step_t = 0
	from_cell = cell
	to_cell = cell


func is_moving() -> bool:
	return not path.is_empty()


## Advances one tick along the path.
func advance() -> void:
	if path.is_empty():
		return
	step_t += 1
	if step_t < STEP_TICKS:
		return
	step_t = 0
	cell = path.pop_front()
	from_cell = cell
	to_cell = cell if path.is_empty() else path[0]


## Fractional grid position between ticks, for smooth drawing.
func visual_cell(alpha: float) -> Vector2:
	if from_cell == to_cell:
		return Vector2(cell)
	var t := clampf((step_t + alpha) / STEP_TICKS, 0.0, 1.0)
	return Vector2(from_cell).lerp(Vector2(to_cell), t)
