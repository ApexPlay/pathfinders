extends Node2D
## Wires the simulation to the views, camera and HUD,
## and runs the simulation at a fixed tick rate independent of frame rate.

const SEED := 20261212
const MAX_STEPS_PER_FRAME := 12

var world: GameWorld
var map_view: MapView
var entities: EntitiesView
var camera: CameraController
var hud: Hud
var _accumulator := 0.0
var _speed := 1.0
var _build_mode := ""


func _ready() -> void:
	world = GameWorld.new(SEED)

	map_view = MapView.new()
	map_view.world = world
	add_child(map_view)

	entities = EntitiesView.new()
	entities.world = world
	add_child(entities)

	camera = CameraController.new()
	add_child(camera)
	camera.make_current()
	camera.position = Iso.to_world(Vector2(world.headquarters().cell))
	camera.set_world_bounds(world.map.width, world.map.height)
	camera.tapped.connect(_on_tapped)
	camera.hovered.connect(_on_hovered)

	hud = Hud.new()
	hud.world = world
	add_child(hud)
	hud.build_selected.connect(_on_build_selected)
	hud.speed_changed.connect(func(s: float) -> void: _speed = s)
	camera.ui_blocker = hud.blocks
	hud.demolish_confirmed.connect(func(id: int) -> void: world.queue_command(Commands.demolish(id)))


func _process(delta: float) -> void:
	var dt := 1.0 / GameWorld.TICKS_PER_SECOND
	_accumulator += delta * _speed
	var steps := 0
	while _accumulator >= dt and steps < MAX_STEPS_PER_FRAME:
		world.step()
		_accumulator -= dt
		steps += 1
	if steps == MAX_STEPS_PER_FRAME:
		_accumulator = 0.0
	entities.marked = hud.marked
	if entities.selected_id >= 0 and world.buildings[entities.selected_id].demolished:
		entities.selected_id = -1
	entities.alpha = clampf(_accumulator / dt, 0.0, 1.0)


func _unhandled_key_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		hud.stop_demolishing()


func _on_tapped(world_pos: Vector2) -> void:
	var cell := Iso.to_cell(world_pos)
	entities.hover_cell = cell
	if _build_mode == "demolish":
		hud.tap_demolish(world.building_at(cell))
		return
	if _build_mode != "":
		world.queue_command(Commands.place(_build_mode, cell))
		return
	var b := world.building_at(cell)
	if b != hud.selected_building:
		hud.disarm()
	hud.selected_building = b
	entities.selected_id = b.id if b != null else -1


func _on_hovered(world_pos: Vector2) -> void:
	entities.hover_cell = Iso.to_cell(world_pos)


func _on_build_selected(type_id: String) -> void:
	_build_mode = type_id
	entities.build_mode = type_id
	if type_id != "":
		entities.selected_id = -1
