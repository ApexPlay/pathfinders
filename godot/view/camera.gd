class_name CameraController
extends Camera2D
## Touch: drag to pan, pinch to zoom, tap to select or build.
## Mouse/trackpad: left-drag or right-drag to pan, wheel or pinch to zoom, click to tap.

signal tapped(world_pos: Vector2)
signal hovered(world_pos: Vector2)

const MIN_ZOOM := 0.45
const MAX_ZOOM := 2.5
const TAP_SLOP := 14.0
const TAP_MS := 450

var ui_blocker: Callable  ## returns true when a screen point is over the HUD
var _touches := {}
var _pinch_dist := 0.0
var _pinch_zoom := 1.0
var _tap_pos := Vector2.ZERO
var _tap_time := 0
var _tap_cancelled := false
var _touch_on_ui := false
var _mouse_down := false
var _mouse_dragging := false
var _mouse_pan := false
var _bounds := Rect2()


func set_world_bounds(w: int, h: int) -> void:
	_bounds = Rect2(Iso.to_world(Vector2(0, 0)), Vector2.ZERO)
	_bounds = _bounds.expand(Iso.to_world(Vector2(w, 0)))
	_bounds = _bounds.expand(Iso.to_world(Vector2(0, h)))
	_bounds = _bounds.expand(Iso.to_world(Vector2(w, h)))


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		_on_touch(event)
	elif event is InputEventScreenDrag:
		_on_drag(event)
	elif event is InputEventMouseButton and event.device != InputEvent.DEVICE_ID_EMULATION:
		_on_mouse_button(event)
	elif event is InputEventMouseMotion and event.device != InputEvent.DEVICE_ID_EMULATION:
		_on_mouse_motion(event)
	elif event is InputEventMagnifyGesture:
		_set_zoom(zoom.x * event.factor)
	elif event is InputEventPanGesture:
		position += event.delta * 6.0 / zoom.x
		_clamp()


func _on_touch(e: InputEventScreenTouch) -> void:
	if e.pressed:
		_touches[e.index] = e.position
		if _touches.size() == 1:
			_tap_pos = e.position
			_tap_time = Time.get_ticks_msec()
			_touch_on_ui = _blocked(e.position)
			_tap_cancelled = _touch_on_ui
		elif _touches.size() == 2:
			_pinch_dist = _touch_distance()
			_pinch_zoom = zoom.x
			_tap_cancelled = true
	else:
		_touches.erase(e.index)
		if _touches.is_empty() and not _tap_cancelled and Time.get_ticks_msec() - _tap_time < TAP_MS:
			tapped.emit(_screen_to_world(e.position))


func _on_drag(e: InputEventScreenDrag) -> void:
	_touches[e.index] = e.position
	if _touches.size() >= 2:
		var d := _touch_distance()
		if _pinch_dist > 0.0:
			_set_zoom(_pinch_zoom * d / _pinch_dist)
		return
	if _touch_on_ui:
		return
	if e.position.distance_to(_tap_pos) > TAP_SLOP:
		_tap_cancelled = true
	if _tap_cancelled:
		position -= e.relative / zoom.x
		_clamp()


func _on_mouse_button(e: InputEventMouseButton) -> void:
	match e.button_index:
		MOUSE_BUTTON_WHEEL_UP:
			if e.pressed:
				_set_zoom(zoom.x * 1.1)
		MOUSE_BUTTON_WHEEL_DOWN:
			if e.pressed:
				_set_zoom(zoom.x / 1.1)
		MOUSE_BUTTON_LEFT:
			if e.pressed:
				_mouse_down = true
				_mouse_dragging = false
				_tap_pos = e.position
			else:
				if _mouse_down and not _mouse_dragging and not _blocked(e.position):
					tapped.emit(_screen_to_world(e.position))
				_mouse_down = false
		MOUSE_BUTTON_RIGHT, MOUSE_BUTTON_MIDDLE:
			_mouse_pan = e.pressed


func _on_mouse_motion(e: InputEventMouseMotion) -> void:
	hovered.emit(_screen_to_world(e.position))
	if _mouse_down and e.position.distance_to(_tap_pos) > TAP_SLOP:
		_mouse_dragging = true
	if _mouse_dragging or _mouse_pan:
		position -= e.relative / zoom.x
		_clamp()


func _touch_distance() -> float:
	var pts := _touches.values()
	if pts.size() < 2:
		return 0.0
	return (pts[0] as Vector2).distance_to(pts[1])


func _set_zoom(z: float) -> void:
	z = clampf(z, MIN_ZOOM, MAX_ZOOM)
	zoom = Vector2(z, z)


func _clamp() -> void:
	if _bounds.size != Vector2.ZERO:
		position = position.clamp(_bounds.position, _bounds.end)


func _blocked(p: Vector2) -> bool:
	return ui_blocker.is_valid() and ui_blocker.call(p)


func _screen_to_world(p: Vector2) -> Vector2:
	return get_viewport().get_canvas_transform().affine_inverse() * p
