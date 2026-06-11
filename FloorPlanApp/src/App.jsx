import React, { useState, useRef } from 'react';
import { Stage, Layer, Line, Circle, Text, Group } from 'react-konva';

export default function FloorPlanApp() {
  // Modes: 'select' | 'wall' | 'door' | 'window' | 'label'
  const [mode, setMode] = useState('wall');
  const [walls, setWalls] = useState([]);
  const [selectedWallId, setSelectedWallId] = useState(null);
  const [showAnchorFill, setShowAnchorFill] = useState(true);
  const [labels, setLabels] = useState([]);
  
  // State for drawing a new wall
  const [newWallStart, setNewWallStart] = useState(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  const stageRef = useRef(null);

  // Stage transform state for pan/zoom
  const [scale, setScale] = useState(1);
  const [stagePos, setStagePos] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [lastPan, setLastPan] = useState({ x: 0, y: 0 });

  // Snapping thresholds (in pixels)
  const SNAP_ENDPOINT_DIST = 12; // snap to other wall endpoints
  const GRID_SIZE = 20; // grid cell size (was 40)

  // Get current mouse coordinates relative to the canvas stage
  const getMouseCoords = (e) => {
    const stage = stageRef.current || e.target.getStage();
    const pointer = stage.getPointerPosition();
    // convert screen pointer to stage coordinates (account for pan/zoom)
    const x = (pointer.x - stagePos.x) / scale;
    const y = (pointer.y - stagePos.y) / scale;
    return { x: Math.round(x), y: Math.round(y) };
  };

  const screenToWorld = (pos) => ({ x: (pos.x - stagePos.x) / scale, y: (pos.y - stagePos.y) / scale });
  const worldToScreen = (p) => ({ x: p.x * scale + stagePos.x, y: p.y * scale + stagePos.y });

  // Project point (px,py) onto segment (x1,y1)-(x2,y2)
  const projectPointOnSegment = (px, py, x1, y1, x2, y2) => {
    const vx = x2 - x1;
    const vy = y2 - y1;
    const wx = px - x1;
    const wy = py - y1;
    const vlen2 = vx * vx + vy * vy;
    if (vlen2 === 0) return { x: x1, y: y1, t: 0 };
    const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / vlen2));
    return { x: x1 + t * vx, y: y1 + t * vy, t };
  };

  // Snap coordinates to the nearest grid intersection
  const snapToGrid = (x, y) => ({ x: Math.round(x / GRID_SIZE) * GRID_SIZE, y: Math.round(y / GRID_SIZE) * GRID_SIZE });

  // Find nearest wall endpoint to (x,y). Returns {x,y} or null
  const findNearestWallEndpoint = (x, y) => {
    let nearest = null;
    let bestDist = SNAP_ENDPOINT_DIST;
    walls.forEach(w => {
      [[w.startX, w.startY], [w.endX, w.endY]].forEach(([ex, ey]) => {
        const d = Math.hypot(ex - x, ey - y);
        if (d <= bestDist) {
          bestDist = d;
          nearest = { x: ex, y: ey };
        }
      });
    });
    return nearest;
  };

  

  // Snap the endpoint to 45-degree increments relative to origin
  const snapTo45Degrees = (origin, x, y) => {
    const dx = x - origin.x;
    const dy = y - origin.y;
    const len = Math.hypot(dx, dy) || 0;
    if (len === 0) return { x, y };
    let angle = Math.atan2(dy, dx) * (180 / Math.PI);
    // round angle to nearest 45 deg
    const snapped = Math.round(angle / 45) * 45;
    const rad = (snapped * Math.PI) / 180;
    return { x: Math.round(origin.x + len * Math.cos(rad)), y: Math.round(origin.y + len * Math.sin(rad)) };
  };

  // Update wall endpoint positions while dragging anchors; snap live to grid
  const updateWallAnchor = (wallId, pointType, x, y) => {
    const snapped = snapToGrid(x, y);
    setWalls(prev => prev.map(w => {
      if (w.id !== wallId) return w;
      return pointType === 'start'
        ? { ...w, startX: snapped.x, startY: snapped.y }
        : { ...w, endX: snapped.x, endY: snapped.y };
    }));
  };

  // Finalize anchor position when dragging ends: snap to nearest endpoint or grid
  const finalizeWallAnchor = (wallId, pointType, x, y) => {
    const snap = findNearestWallEndpoint(x, y);
    const grid = snapToGrid(x, y);
    setWalls(prev => prev.map(w => {
      if (w.id !== wallId) return w;
      const nx = snap ? snap.x : grid.x;
      const ny = snap ? snap.y : grid.y;
      return pointType === 'start' ? { ...w, startX: nx, startY: ny } : { ...w, endX: nx, endY: ny };
    }));
  };

  

  

  // Handle clicks on the canvas based on selected mode
  const handleCanvasClick = (e) => {
    // Prevent triggering canvas clicks if clicking directly on an item to drag it
    // Allow creation for wall/door/window modes even when clicking over existing shapes
    // Only block clicks when in 'select' mode (to prevent accidental deselects)
    if (e.target !== e.target.getStage() && mode === 'select') return;

    // If clicked on the stage (not on a shape), clear selection
    if (e.target === e.target.getStage()) setSelectedWallId(null);

    const coords = getMouseCoords(e);

    if (mode === 'wall' || mode === 'door' || mode === 'window') {
      if (!newWallStart) {
        // Start drawing wall (snap start to nearby endpoint if present, otherwise to grid)
        const grid = snapToGrid(coords.x, coords.y);
        const snap = findNearestWallEndpoint(coords.x, coords.y);
        setNewWallStart(snap ? snap : grid);
      } else {
        // End drawing wall: snap end to existing endpoint or grid intersection
        let end = findNearestWallEndpoint(coords.x, coords.y);
        if (!end) {
          end = snapToGrid(coords.x, coords.y);
        }
        const newWall = {
          id: `wall-${Date.now()}`,
          startX: newWallStart.x,
          startY: newWallStart.y,
          endX: end.x,
          endY: end.y,
          type: mode === 'door' ? 'door' : mode === 'window' ? 'window' : 'wall',
        };
        setWalls([...walls, newWall]);
        setNewWallStart(null); // Reset
        setSelectedWallId(null);
      }
    } else if (mode === 'label') {
      const roomName = prompt("Enter room name:", "Living Room");
      if (roomName) {
        setLabels([...labels, { id: `label-${Date.now()}`, x: coords.x, y: coords.y, text: roomName }]);
      }
    }
  };

  // Track mouse movement for drawing a wall preview line
  const handleMouseMove = (e) => {
    if ((mode === 'wall' || mode === 'door' || mode === 'window') && newWallStart) {
      const raw = getMouseCoords(e);
      // If near other endpoint, snap preview to it
      const endpointSnap = findNearestWallEndpoint(raw.x, raw.y);
      if (endpointSnap) {
        setMousePos(endpointSnap);
        return;
      }
      // otherwise snap preview to grid intersection
      const gridSnap = snapToGrid(raw.x, raw.y);
      setMousePos(gridSnap);
    }
  };

  // Wheel zoom handler (zoom centered at pointer)
  const handleWheel = (e) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const oldScale = scale;
    const pointer = stage.getPointerPosition();
    const mousePointTo = {
      x: (pointer.x - stagePos.x) / oldScale,
      y: (pointer.y - stagePos.y) / oldScale,
    };
    const scaleBy = e.evt.deltaY > 0 ? 0.95 : 1.05;
    const newScale = Math.max(0.2, Math.min(4, oldScale * scaleBy));
    const newPos = {
      x: pointer.x - mousePointTo.x * newScale,
      y: pointer.y - mousePointTo.y * newScale,
    };
    setScale(newScale);
    setStagePos(newPos);
  };

  

  // Calculate Wall Length (Distance Formula)
  const calculateLength = (x1, y1, x2, y2) => {
    const pixels = Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(y2 - y1, 2));
    // Converting pixels to a mock metric (e.g., 20px = 1 foot/meter)
    return `${(pixels / 20).toFixed(1)} m`;
  };

  return (
    <div style={styles.container}>
      {/* Control Sidebar */}
      <div style={styles.sidebar}>
        <h2 style={styles.title}>Floor Plan App</h2>
        <p style={styles.subtitle}>Select a tool and interact with the canvas</p>
        
        <div style={styles.btnGroup}>
          <button style={{...styles.btn, backgroundColor: mode === 'wall' ? '#007bff' : '#ccc'}} onClick={() => { setMode('wall'); setNewWallStart(null); }}>🧱 Draw Wall</button>
          <button style={{...styles.btn, backgroundColor: mode === 'door' ? '#007bff' : '#ccc'}} onClick={() => setMode('door')}>🚪 Add Door</button>
          <button style={{...styles.btn, backgroundColor: mode === 'window' ? '#007bff' : '#ccc'}} onClick={() => setMode('window')}>🪟 Add Window</button>
          <button style={{...styles.btn, backgroundColor: mode === 'label' ? '#007bff' : '#ccc'}} onClick={() => setMode('label')}>🏷️ Add Room Label</button>
          <button style={{...styles.btn, backgroundColor: mode === 'select' ? '#4caf50' : '#ccc'}} onClick={() => setMode('select')}>🖐️ Move / Select</button>
        </div>

        <button style={{...styles.btn, marginTop: 8, backgroundColor: showAnchorFill ? '#007bff' : '#6c757d'}} onClick={() => setShowAnchorFill(s => !s)}>{showAnchorFill ? 'Hide Anchors' : 'Show Anchors'}</button>

        {selectedWallId && (
          <button style={{...styles.btn, marginTop: 10, backgroundColor: '#d9534f'}} onClick={() => {
            setWalls(prev => prev.filter(w => w.id !== selectedWallId));
            setSelectedWallId(null);
          }}>🗑️ Delete Selected</button>
        )}

        <div style={styles.instructions}>
          <h4>Current Tool: <span style={{color: '#007bff'}}>{mode.toUpperCase()}</span></h4>
          {mode === 'wall' && <p>Click to start wall. Click elsewhere to finish wall. Drag endpoints to resize.</p>}
          {mode === 'door' && <p>Click to start door. Click elsewhere to finish door. Drag endpoints to resize.</p>}
          {mode === 'window' && <p>Click to start window. Click elsewhere to finish window. Drag endpoints to resize.</p>}
          {mode === 'label' && <p>Click to drop a centered text label. Drag text to adjust.</p>}      
        </div>
        
        <button style={styles.clearBtn} onClick={() => { setWalls([]); setLabels([]); setNewWallStart(null); }}>Clear Canvas</button>
      </div>

      {/* Canvas Area */}
      <div style={styles.canvasContainer}>
        <Stage
          width={window.innerWidth - 500}
          height={window.innerHeight}
          onClick={handleCanvasClick}
          onWheel={handleWheel}
          onMouseDown={(e) => {
            if (mode === 'select' && e.target === e.target.getStage()) {
              setIsPanning(true);
              setLastPan({ x: e.evt.clientX, y: e.evt.clientY });
            }
          }}
          onMouseUp={() => setIsPanning(false)}
          onMouseMove={(e) => {
            // panning handled here first
            if (isPanning) {
              const dx = e.evt.clientX - lastPan.x;
              const dy = e.evt.clientY - lastPan.y;
              setStagePos(prev => ({ x: prev.x + dx, y: prev.y + dy }));
              setLastPan({ x: e.evt.clientX, y: e.evt.clientY });
            }
            handleMouseMove(e);
          }}
          ref={stageRef}
          x={stagePos.x}
          y={stagePos.y}
          scaleX={scale}
          scaleY={scale}
          style={{ backgroundColor: '#f8f9fa' }}
        >
          <Layer>
            {/* 1. Grid Background lines for architectural feel */}
            {[...Array(Math.ceil(window.innerWidth / GRID_SIZE))].map((_, i) => (
              <Line key={`v-${i}`} points={[i * GRID_SIZE, 0, i * GRID_SIZE, window.innerHeight]} stroke="#e9ecef" strokeWidth={1} />
            ))}
            {[...Array(Math.ceil(window.innerHeight / GRID_SIZE))].map((_, i) => (
              <Line key={`h-${i}`} points={[0, i * GRID_SIZE, window.innerWidth, i * GRID_SIZE]} stroke="#e9ecef" strokeWidth={1} />
            ))}

            {/* 2. Render Walls */}
            {walls.map((wall) => {
              const lengthText = calculateLength(wall.startX, wall.startY, wall.endX, wall.endY);
              const midX = (wall.startX + wall.endX) / 2;
              const midY = (wall.startY + wall.endY) / 2;

              return (
                <Group key={wall.id} onClick={(e) => {
                  if (mode === 'select') {
                    e.cancelBubble = true;
                    setWalls(prev => {
                      const idx = prev.findIndex(p => p.id === wall.id);
                      if (idx === -1) return prev;
                      const item = prev[idx];
                      const rest = prev.slice(0, idx).concat(prev.slice(idx + 1));
                      return [...rest, item];
                    });
                    setSelectedWallId(wall.id);
                  }
                }}>
                  {/* The actual structural wall line */}
                  <Line
                    points={[wall.startX, wall.startY, wall.endX, wall.endY]}
                    stroke={selectedWallId === wall.id ? '#0000dd' : '#333333'}
                    dash={wall.type === 'door' || wall.type === 'window' ? [4, 6] : undefined}
                    strokeWidth={wall.type === 'door' || wall.type === 'window' ? 2 : 4}
                    lineCap="round"
                  />
                  {/* For doors, draw a small perpendicular quadrant line using the wall as one side */}
                  {wall.type === 'door' && (() => {
                    const dx = wall.endX - wall.startX;
                    const dy = wall.endY - wall.startY;
                    const len = Math.hypot(dx, dy);
                    if (len === 0) return null;
                    // perpendicular unit vector from start
                    const px = -dy / len;
                    const py = dx / len;
                    const L = len; // quadrant arm length equals the door line length
                    const qx = wall.startX + px * L;
                    const qy = wall.startY + py * L;

                    // build arc points from q (angleQ) to wall end (angleEnd) around start as center
                    const angleQ = Math.atan2(qy - wall.startY, qx - wall.startX);
                    const angleEnd = Math.atan2(wall.endY - wall.startY, wall.endX - wall.startX);
                    // compute the smallest signed delta angle from angleQ to angleEnd
                    let delta = angleEnd - angleQ;
                    if (delta > Math.PI) delta -= 2 * Math.PI;
                    if (delta <= -Math.PI) delta += 2 * Math.PI;
                    // Clamp to a quarter circle magnitude to ensure a 90° arc (preserve sign)
                    const quarter = Math.PI / 2;
                    if (Math.abs(delta) > quarter) delta = delta < 0 ? -quarter : quarter;
                    const segments = Math.max(6, Math.round((Math.abs(delta) * 180) / Math.PI / 4));
                    const pts = [];
                    for (let i = 0; i <= segments; i++) {
                      const t = i / segments;
                      const theta = angleQ + t * delta;
                      const ax = wall.startX + Math.cos(theta) * len;
                      const ay = wall.startY + Math.sin(theta) * len;
                      pts.push(ax, ay);
                    }

                    return (
                      <>
                        <Line
                          points={[wall.startX, wall.startY, qx, qy]}
                          stroke="#aaaaaa"
                          strokeWidth={4}
                          lineCap="round"
                        />
                        <Line
                          points={pts}
                          stroke="#aaaaaa"
                          strokeWidth={4}
                          lineCap="round"
                          lineJoin="round"
                        />
                      </>
                    );
                  })()}
                  {/* Wall Length Label */}
                  <Text
                    x={midX - 15}
                    y={midY - 15}
                    text={lengthText}
                    fontSize={12}
                    fill="#666"
                    fontStyle="bold"
                  />
                  {/* Interactive Draggable Wall Endpoints (visible in wall/select modes) */}
                  {
                    <>
                      <Circle
                        x={wall.startX}
                        y={wall.startY}
                        radius={6}
                        fill={showAnchorFill ? '#007bff' : 'transparent'}
                        draggable
                        dragBoundFunc={(pos) => {
                          const stage = stageRef.current;
                          const pad = GRID_SIZE * 2;
                          const stageW = window.innerWidth - 500;
                          const stageH = window.innerHeight;
                          if (!stage) return snapToGrid(pos.x, pos.y);
                          const pointer = stage.getPointerPosition();
                          const world = screenToWorld(pointer);
                          let snapped = snapToGrid(world.x, world.y);
                          // clamp to grid extents with padding
                          snapped.x = Math.max(-pad, Math.min(snapped.x, stageW + pad));
                          snapped.y = Math.max(-pad, Math.min(snapped.y, stageH + pad));
                          return worldToScreen(snapped);
                        }}
                        onMouseDown={(e) => { if (mode === 'select') e.cancelBubble = true; }}
                        onClick={(e) => { if (mode === 'select') e.cancelBubble = true; }}
                        onDragMove={(e) => {
                          const stage = stageRef.current;
                          const pointer = stage ? stage.getPointerPosition() : { x: e.target.x(), y: e.target.y() };
                          const world = screenToWorld(pointer);
                          updateWallAnchor(wall.id, 'start', Math.round(world.x), Math.round(world.y));
                        }}
                        onDragEnd={(e) => {
                          const stage = stageRef.current;
                          const pointer = stage ? stage.getPointerPosition() : { x: e.target.x(), y: e.target.y() };
                          const world = screenToWorld(pointer);
                          finalizeWallAnchor(wall.id, 'start', Math.round(world.x), Math.round(world.y));
                        }}
                      />
                      <Circle
                        x={wall.endX}
                        y={wall.endY}
                        radius={6}
                        fill={showAnchorFill ? '#007bff' : 'transparent'}
                        draggable
                        dragBoundFunc={(pos) => {
                          const stage = stageRef.current;
                          const pad = GRID_SIZE * 2;
                          const stageW = window.innerWidth - 500;
                          const stageH = window.innerHeight;
                          if (!stage) return snapToGrid(pos.x, pos.y);
                          const pointer = stage.getPointerPosition();
                          const world = screenToWorld(pointer);
                          let snapped = snapToGrid(world.x, world.y);
                          // clamp to grid extents with padding
                          snapped.x = Math.max(-pad, Math.min(snapped.x, stageW + pad));
                          snapped.y = Math.max(-pad, Math.min(snapped.y, stageH + pad));
                          return worldToScreen(snapped);
                        }}
                        onMouseDown={(e) => { if (mode === 'select') e.cancelBubble = true; }}
                        onClick={(e) => { if (mode === 'select') e.cancelBubble = true; }}
                        onDragMove={(e) => {
                          const stage = stageRef.current;
                          const pointer = stage ? stage.getPointerPosition() : { x: e.target.x(), y: e.target.y() };
                          const world = screenToWorld(pointer);
                          updateWallAnchor(wall.id, 'end', Math.round(world.x), Math.round(world.y));
                        }}
                        onDragEnd={(e) => {
                          const stage = stageRef.current;
                          const pointer = stage ? stage.getPointerPosition() : { x: e.target.x(), y: e.target.y() };
                          const world = screenToWorld(pointer);
                          finalizeWallAnchor(wall.id, 'end', Math.round(world.x), Math.round(world.y));
                        }}
                      />
                    </>
                  }
                </Group>
              );
            })}

            {/* 3. Render Live Wall Preview Line (while drawing) */}
            {(mode === 'wall' || mode === 'door' || mode === 'window') && newWallStart && (
              <Line
                points={[newWallStart.x, newWallStart.y, mousePos.x, mousePos.y]}
                stroke="#007bff"
                strokeWidth={4}
                dash={mode === 'door' || mode === 'window' ? [4, 4] : undefined}
              />
            )}

            {/* 6. Render Room Labels */}
            {labels.map((label) => (
              <Text
                key={label.id}
                x={label.x}
                y={label.y}
                text={label.text}
                fontSize={16}
                fontStyle="bold"
                fill="#2b2d42"
                align="center"
                draggable
                onDragEnd={(e) => {
                  // Keep label position saved where user dropped it (stage/world coords)
                  setLabels(labels.map(l => l.id === label.id ? { ...l, x: Math.round(e.target.x()), y: Math.round(e.target.y()) } : l));
                }}
              />
            ))}
          </Layer>
        </Stage>
            </div>
          </div>
  );
}

const styles = {
  container: { width: '100%', display: 'flex', fontFamily: 'system-ui, sans-serif', overflow: 'hidden', height: '100vh' },
  sidebar: { width: '500px', padding: '20px', backgroundColor: '#1e1e24', color: '#fff', display: 'flex', flexDirection: 'column', gap: '15px', zIndex: 10 },
  title: { margin: 0, fontSize: '24px', color: '#4caf50' },
  subtitle: { margin: 0, fontSize: '13px', color: '#aaa' },
  btnGroup: { display: 'flex', flexDirection: 'column', gap: '10px' },
  btn: { padding: '12px', border: 'none', borderRadius: '6px', color: '#fff', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px', textAlign: 'left', transition: '0.2s' },
  instructions: { backgroundColor: '#2a2a35', padding: '15px', borderRadius: '6px', fontSize: '13px', lineHeight: '1.5' },
  clearBtn: { marginTop: 'auto', padding: '10px', backgroundColor: '#d9534f', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' },
  canvasContainer: { flex: 1, position: 'relative', cursor: 'crosshair' }
};