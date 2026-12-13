class_name Hud
extends CanvasLayer
## Touch-friendly HUD: stock, pause and speed along the top,
## build buttons along the bottom, and info about the tapped building.

signal build_selected(type_id: String)
signal speed_changed(speed: float)
signal demolish_confirmed(building_id: int)

const SPEEDS := [1.0, 2.0, 4.0]
const CONFIRM_SECONDS := 3.0  ## how long a first demolish tap waits for the second

var world: GameWorld
var selected_building: Building = null
var _top: PanelContainer
var _bottom: PanelContainer
var _stock: Label
var _info: Label
var _message: Label
var _message_left := 0.0
var _speed_button: Button
var _pause_button: Button
var _speed_index := 0
var _paused := false
var _buttons := {}
var _mode := ""
var _refresh_left := 0.0
var marked := {}  ## ids of the buildings a second demolish tap would remove
var _demolish_button: Button
var _armed_id := -1
var _armed_left := 0.0


func _ready() -> void:
	var theme := Theme.new()
	theme.default_font_size = 20
	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.theme = theme
	add_child(root)

	var top_box := VBoxContainer.new()
	top_box.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(top_box)
	_top = PanelContainer.new()
	top_box.add_child(_top)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 12)
	_top.add_child(row)
	_stock = Label.new()
	_stock.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_stock.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	row.add_child(_stock)
	_pause_button = _make_button("Pause", Vector2(110, 56))
	_pause_button.pressed.connect(_on_pause)
	row.add_child(_pause_button)
	_speed_button = _make_button("1x", Vector2(80, 56))
	_speed_button.pressed.connect(_on_speed)
	row.add_child(_speed_button)
	_message = _make_label()
	_message.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_message.add_theme_color_override("font_color", Color(1, 0.94, 0.6))
	top_box.add_child(_message)

	var bottom_box := VBoxContainer.new()
	bottom_box.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	bottom_box.grow_vertical = Control.GROW_DIRECTION_BEGIN
	bottom_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(bottom_box)
	_info = _make_label()
	bottom_box.add_child(_info)
	_demolish_button = _make_button("Demolish", Vector2(160, 56))
	_demolish_button.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_demolish_button.modulate = Color(1, 0.55, 0.5)
	_demolish_button.visible = false
	_demolish_button.pressed.connect(func() -> void: tap_demolish(selected_building))
	bottom_box.add_child(_demolish_button)
	_bottom = PanelContainer.new()
	bottom_box.add_child(_bottom)
	var bar := HBoxContainer.new()
	bar.alignment = BoxContainer.ALIGNMENT_CENTER
	bar.add_theme_constant_override("separation", 8)
	_bottom.add_child(bar)
	for type_id in BuildingTypes.all_ids():
		var def := BuildingTypes.get_def(type_id)
		if not def.get("placeable", true):
			continue
		var btn := _make_button("%s\n%s" % [def.get("name", type_id), _cost_text(def)], Vector2(150, 78))
		btn.add_theme_font_size_override("font_size", 17)
		btn.toggle_mode = true
		btn.pressed.connect(_on_build_pressed.bind(type_id))
		bar.add_child(btn)
		_buttons[type_id] = btn
	var demolish := _make_button("Demolish\ntap twice", Vector2(120, 78))
	demolish.add_theme_font_size_override("font_size", 17)
	demolish.toggle_mode = true
	demolish.pressed.connect(_on_build_pressed.bind("demolish"))
	bar.add_child(demolish)
	_buttons["demolish"] = demolish


func _process(delta: float) -> void:
	if world == null:
		return
	while not world.messages.is_empty():
		show_message(world.messages.pop_front())
	if _message_left > 0.0:
		_message_left -= delta
		if _message_left <= 0.0:
			_message.text = ""
	if _armed_id >= 0:
		_armed_left -= delta
		if _armed_left <= 0.0 or Demolish.check(world, _armed_id) != "":
			disarm()
	if selected_building != null and selected_building.demolished:
		selected_building = null
	var removable := selected_building != null and Demolish.check(world, selected_building.id) == ""
	_demolish_button.visible = removable
	if removable:
		_demolish_button.text = _confirm_text() if _armed_id == selected_building.id else "Demolish"
	_refresh_left -= delta
	if _refresh_left > 0.0:
		return
	_refresh_left = 0.25
	_stock.text = _stock_text()
	_info.text = describe(selected_building) if selected_building != null else _hint()


## True when a screen point is over the HUD, so taps there don't hit the map.
func blocks(p: Vector2) -> bool:
	if _demolish_button.visible and _demolish_button.get_global_rect().has_point(p):
		return true
	return _top.get_global_rect().has_point(p) or _bottom.get_global_rect().has_point(p)


## The first tap on a building arms it; a second within a few seconds demolishes it.
func tap_demolish(b: Building) -> void:
	if b == null:
		disarm()
		return
	var err := Demolish.check(world, b.id)
	if err != "":
		disarm()
		show_message(err)
		return
	if _armed_id == b.id:
		demolish_confirmed.emit(b.id)
		disarm()
		return
	_armed_id = b.id
	_armed_left = CONFIRM_SECONDS
	marked.clear()
	marked[b.id] = true
	for other in Demolish.doomed_by(world, b.id):
		marked[other.id] = true
	_refresh_left = 0.0


func disarm() -> void:
	_armed_id = -1
	marked.clear()
	_refresh_left = 0.0


func _confirm_text() -> String:
	var others := marked.size() - 1
	if others > 0:
		return "Confirm: also destroys %d building%s" % [others, "s" if others > 1 else ""]
	return "Confirm demolish?"


func show_message(text: String) -> void:
	_message.text = text
	_message_left = 3.0


func describe(b: Building) -> String:
	var lines := PackedStringArray([b.display_name()])
	if not b.constructed:
		var need := PackedStringArray()
		var cost := b.cost()
		for good in cost:
			need.append("%s %d/%d" % [BuildingTypes.good_name(good), Building.count(b.delivered, good), cost[good]])
		lines.append("Under construction: " + ", ".join(need))
	elif b.is_storage():
		lines.append("Storehouse. New carriers come from here.")
	else:
		lines.append(_worker_status(b))
		if not b.stock_in.is_empty():
			lines.append("Waiting to use: " + _list(b.stock_in))
		if b.total_out() > 0:
			lines.append("Ready for pickup: " + _list(b.stock_out))
	return "  " + "\n  ".join(lines)


func _worker_status(b: Building) -> String:
	if not b.def.has("worker"):
		return ""
	if b.worker_id == -1:
		return "Waiting for a free carrier to become the %s" % b.def["worker"]
	var s := world.settlers[b.worker_id]
	match s.state:
		Settler.State.TO_WORKPLACE:
			return "Worker is on the way"
		Settler.State.INSIDE:
			if b.kind() == "military":
				return "Manned. The land around it is yours."
			if b.kind() == "convert":
				return "Working" if b.work_timer > 0 else "Waiting for materials"
			if b.total_out() >= Building.OUTPUT_CAP:
				return "Stock is full, waiting for carriers"
			return "Resting"
		Settler.State.WORKING:
			return "Working outside"
	return "Worker is out"


func _hint() -> String:
	if _mode == "demolish":
		if _armed_id >= 0:
			return "  %s Tap the %s again." % [_confirm_text(), world.buildings[_armed_id].display_name()]
		return "  Tap one of your buildings twice to demolish it. Tap Demolish again to stop."
	if _mode != "":
		return "  Tap the map to place a %s. Tap its button again to stop." % BuildingTypes.get_def(_mode).get("name", _mode)
	return "  Tap a building to see what it's doing. Drag to move, pinch to zoom."


func _stock_text() -> String:
	var hq := world.headquarters()
	var parts := PackedStringArray()
	var goods := BuildingTypes.goods()
	for good in goods:
		parts.append("%s %d" % [goods[good].get("name", good), Building.count(hq.stock_out, good)])
	var secs := world.tick / GameWorld.TICKS_PER_SECOND
	return "  %s     Settlers %d (%d free)     %d:%02d" % [
		"   ".join(parts), world.settlers.size(), world.idle_carriers().size(), secs / 60, secs % 60]


func _list(d: Dictionary) -> String:
	var parts := PackedStringArray()
	for good in d:
		if int(d[good]) > 0:
			parts.append("%s %d" % [BuildingTypes.good_name(good), int(d[good])])
	return ", ".join(parts)


func _cost_text(def: Dictionary) -> String:
	var parts := PackedStringArray()
	var cost: Dictionary = def.get("cost", {})
	for good in cost:
		parts.append("%d %s" % [int(cost[good]), BuildingTypes.good_name(good).to_lower()])
	return ", ".join(parts)


## Puts the demolish tool away (Esc).
func stop_demolishing() -> void:
	if _mode == "demolish":
		_buttons["demolish"].button_pressed = false
		_on_build_pressed("demolish")
	else:
		disarm()


func _on_build_pressed(type_id: String) -> void:
	var on: bool = _buttons[type_id].button_pressed
	_mode = type_id if on else ""
	disarm()
	for id in _buttons:
		if id != type_id:
			_buttons[id].button_pressed = false
	if on:
		selected_building = null
	build_selected.emit(_mode)


func _on_pause() -> void:
	_paused = not _paused
	_pause_button.text = "Play" if _paused else "Pause"
	speed_changed.emit(0.0 if _paused else SPEEDS[_speed_index])


func _on_speed() -> void:
	_speed_index = (_speed_index + 1) % SPEEDS.size()
	_speed_button.text = "%dx" % int(SPEEDS[_speed_index])
	if not _paused:
		speed_changed.emit(SPEEDS[_speed_index])


func _make_button(text: String, min_size: Vector2) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = min_size
	b.focus_mode = Control.FOCUS_NONE
	return b


func _make_label() -> Label:
	var l := Label.new()
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	l.add_theme_color_override("font_outline_color", Color.BLACK)
	l.add_theme_constant_override("outline_size", 6)
	return l
