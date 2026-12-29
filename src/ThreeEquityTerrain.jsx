import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { formatMoney } from './data';
import { summarizeTrades } from './tradingAnalytics';

function valueText(value, metric) {
  return metric === 'r' ? `${Number(value).toFixed(2)}R` : formatMoney(Number(value));
}

/** A small, restrained WebGL scene. It has no continuous render loop: it only redraws on input. */
export default function ThreeEquityTerrain({ trades, metric, target, drawdownFloor, paths, showHistory, showFuture, showPaths, showPlanes, showParticles, lowPower, cameraState, dragMode, onCameraChange, onUnavailable }) {
  const host = useRef(null), rendererRef = useRef(null), sceneRef = useRef(null), cameraRef = useRef(null), pointsRef = useRef(null), pointerMap = useRef(new Map()), gesture = useRef(null), orientRef = useRef(null);
  const cameraStateRef = useRef(cameraState), dragModeRef = useRef(dragMode), onCameraChangeRef = useRef(onCameraChange), onUnavailableRef = useRef(onUnavailable);
  cameraStateRef.current = cameraState; dragModeRef.current = dragMode; onCameraChangeRef.current = onCameraChange; onUnavailableRef.current = onUnavailable;
  const [tooltip, setTooltip] = useState(null);
  const history = useMemo(() => summarizeTrades(trades, metric).points, [trades, metric]);
  const lastEquity = history.at(-1)?.equity || 0;
  const targetLevel = target == null ? null : lastEquity + Number(target);
  const floorLevel = drawdownFloor == null ? null : lastEquity + Number(drawdownFloor);
  const chartValues = [...history.map(point => point.equity), ...paths.flatMap(path => path.trail.map(value => lastEquity + value)), targetLevel, floorLevel].filter(Number.isFinite);
  const tickMin = Math.min(0, ...chartValues), tickMax = Math.max(1, ...chartValues), tickRange = Math.max(1, tickMax - tickMin);
  const tickValues = Array.from({length:5},(_,index)=>tickMin+tickRange*index/4);
  const firstDate = history[0]?.trade.exitDate || history[0]?.trade.date || 'Date not recorded';
  const lastDate = history.at(-1)?.trade.exitDate || history.at(-1)?.trade.date || 'Date not recorded';

  useEffect(() => {
    if (!host.current || !history.length) return undefined;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: lowPower ? 'low-power' : 'high-performance' });
    } catch {
      onUnavailableRef.current?.();
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1 : 1.65));
    renderer.setSize(host.current.clientWidth, host.current.clientHeight, false);
    renderer.setClearColor('#070706', 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    rendererRef.current = renderer;
    host.current.replaceChildren(renderer.domElement);
    renderer.domElement.setAttribute('aria-label', `Interactive 3D equity terrain. Actual ${metric === 'r' ? 'R-multiple' : 'realized P and L'} history, with separately simulated paths.`);
    renderer.domElement.setAttribute('role', 'img');

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#070706');
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(42, Math.max(1, host.current.clientWidth) / Math.max(1, host.current.clientHeight), 0.1, 250);
    cameraRef.current = camera;
    const root = new THREE.Group(); scene.add(root);
    const allValues = [...history.map(item => item.equity), ...paths.flatMap(path => path.trail.map(value => lastEquity + value)), targetLevel, floorLevel].filter(Number.isFinite);
    const minValue = Math.min(0, ...allValues), maxValue = Math.max(1, ...allValues), center = (maxValue + minValue) / 2;
    const valueRange = Math.max(1, maxValue - minValue), yScale = 6 / valueRange;
    const futureSteps = Math.max(1, ...paths.map(path => path.trail.length - 1));
    const pathLimit = history.length + futureSteps;
    const xAt = index => (index / Math.max(1, pathLimit - 1)) * 12 - 6;
    const yAt = value => (value - center) * yScale;
    const zAt = index => paths.length < 2 ? 0 : (index / (paths.length - 1) - .5) * 4.2;
    const floorY = (Math.min(0, ...allValues) - center) * yScale - .55;

    const grid = new THREE.GridHelper(12, 12, new THREE.Color('#695832'), new THREE.Color('#28241d'));
    grid.position.set(0, floorY, 0); root.add(grid);
    const axisMaterial = new THREE.LineBasicMaterial({ color: '#82734e', transparent: true, opacity: .58 });
    const axisGeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-6, floorY, 0), new THREE.Vector3(6, floorY, 0), new THREE.Vector3(-6, floorY, -2.25), new THREE.Vector3(-6, floorY, 2.25)]);
    const axes = new THREE.LineSegments(axisGeometry, axisMaterial); root.add(axes);

    const particlePositions = [], particleColors = [];
    if (showParticles && showHistory) {
      const lanes = lowPower ? 1 : 5;
      let seed = 369; const random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
      history.forEach((point, index) => {
        for (let lane = 0; lane < lanes; lane++) {
          particlePositions.push(xAt(index), yAt(point.equity + (random() - .5) * valueRange * .035), (lane / Math.max(1, lanes - 1) - .5) * 2.2 + (random() - .5) * .22);
          const alpha = .2 + random() * .62;
          particleColors.push(.77 * alpha, .64 * alpha, .36 * alpha);
        }
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(particlePositions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(particleColors, 3));
      root.add(new THREE.Points(geometry, new THREE.PointsMaterial({ size: lowPower ? .035 : .045, vertexColors: true, transparent: true, opacity: .88, sizeAttenuation: true, depthWrite: false })));
    }

    if (showHistory) {
      const coordinates = history.map((point, index) => new THREE.Vector3(xAt(index), yAt(point.equity), 0));
      if (coordinates.length > 1) root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(coordinates), new THREE.LineBasicMaterial({ color: '#e2c477', linewidth: 2 })));
      const pointGeometry = new THREE.BufferGeometry().setFromPoints(coordinates);
      const pointObject = new THREE.Points(pointGeometry, new THREE.PointsMaterial({ color: '#f0d994', size: .105, sizeAttenuation: true }));
      pointObject.userData.history = history; pointsRef.current = pointObject; root.add(pointObject);
    }

    if (showFuture && showPaths) {
      paths.forEach((path, index) => {
        const points = [new THREE.Vector3(xAt(Math.max(0, history.length - 1)), yAt(lastEquity), zAt(index)), ...path.trail.slice(1).map((value, step) => new THREE.Vector3(xAt(history.length + step), yAt(lastEquity + value), zAt(index)))];
        root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineDashedMaterial({ color: '#b3a58a', transparent: true, opacity: .47, dashSize: .12, gapSize: .09 })));
        root.children.at(-1).computeLineDistances();
      });
    }

    function marker(point, color, radius) {
      if (!point) return;
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, lowPower ? 8 : 12, lowPower ? 6 : 8), new THREE.MeshBasicMaterial({ color }));
      mesh.position.set(xAt(point.index), yAt(point.equity), .04); root.add(mesh);
    }
    if (showHistory) {
      let high = history[0], low = history[0]; history.forEach(point => { if (point.equity > high.equity) high = point; if (point.equity < low.equity) low = point; });
      marker(high, '#e4ce89', .09); marker(low, '#9f5558', .08); marker(history.at(-1), '#fff0bd', .13);
    }
    if (showPlanes && targetLevel != null) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.5), new THREE.MeshBasicMaterial({ color: '#91aa75', transparent: true, opacity: .045, side: THREE.DoubleSide, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, yAt(targetLevel), 0); root.add(mesh);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-6, yAt(targetLevel), -2.25), new THREE.Vector3(6, yAt(targetLevel), -2.25)]), new THREE.LineDashedMaterial({ color: '#9db783', transparent: true, opacity: .8, dashSize: .18, gapSize: .12 })); line.computeLineDistances(); root.add(line);
    }
    if (showPlanes && floorLevel != null) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.5), new THREE.MeshBasicMaterial({ color: '#8a353d', transparent: true, opacity: .055, side: THREE.DoubleSide, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, yAt(floorLevel), 0); root.add(mesh);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-6, yAt(floorLevel), -2.25), new THREE.Vector3(6, yAt(floorLevel), -2.25)]), new THREE.LineDashedMaterial({ color: '#bc5b61', transparent: true, opacity: .85, dashSize: .13, gapSize: .13 })); line.computeLineDistances(); root.add(line);
    }

    const resize = () => {
      if (!host.current || !cameraRef.current) return;
      const width = Math.max(1, host.current.clientWidth), height = Math.max(1, host.current.clientHeight);
      camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height, false); renderer.render(scene, camera);
    };
    const observer = new ResizeObserver(resize); observer.observe(host.current);
    const render = () => { if (!rendererRef.current) return; renderer.render(scene, camera); };
    function orient() {
      const state = cameraStateRef.current || {};
      const angle = (state.angle ?? 27) * Math.PI / 180;
      const zoom = state.zoom ?? 1;
      const targetPoint = new THREE.Vector3((state.panX || 0) / 80, (state.panY || 0) / -85, 0);
      const radius = 14 / Math.max(.55, zoom), elevation = .88;
      camera.position.set(targetPoint.x + Math.sin(angle) * radius, targetPoint.y + Math.sin(elevation) * radius, Math.cos(angle) * radius);
      camera.lookAt(targetPoint); render();
    }
    orientRef.current = orient; orient();
    const raycaster = new THREE.Raycaster(); raycaster.params.Points.threshold = .16;
    const pointFromEvent = event => {
      const rect = renderer.domElement.getBoundingClientRect();
      return { x: ((event.clientX - rect.left) / rect.width) * 2 - 1, y: -((event.clientY - rect.top) / rect.height) * 2 + 1, screenX: event.clientX - rect.left, screenY: event.clientY - rect.top };
    };
    const inspect = event => {
      if (!pointsRef.current || !showHistory) return;
      const point = pointFromEvent(event); raycaster.setFromCamera(new THREE.Vector2(point.x, point.y), camera);
      const hit = raycaster.intersectObject(pointsRef.current)[0];
      if (!hit) { setTooltip(null); return; }
      const index = hit.index, record = history[index]; if (!record) return;
      const trade = record.trade;
      setTooltip({ x: point.screenX, y: point.screenY, text: `${trade.exitDate || trade.date || 'Date unknown'} · ${valueText(record.equity, metric)} cumulative · ${trade.title || trade.instrument || 'Trade'}` });
    };
    let moved = false;
    const onDown = event => {
      renderer.domElement.setPointerCapture(event.pointerId);
      const map = pointerMap.current; map.set(event.pointerId, { x: event.clientX, y: event.clientY }); moved = false;
      if (map.size === 1) gesture.current = { x: event.clientX, y: event.clientY, camera: { ...(cameraStateRef.current || {}) } };
      else if (map.size === 2) { const points = [...map.values()]; gesture.current = { pinch: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y), zoom: cameraStateRef.current?.zoom ?? 1 }; }
    };
    const onMove = event => {
      const map = pointerMap.current;
      if (!map.has(event.pointerId)) { inspect(event); return; }
      map.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (map.size > 1) {
        const points = [...map.values()], distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
        if (gesture.current?.pinch) onCameraChangeRef.current?.(current => ({ ...current, zoom: Math.max(.55, Math.min(2.3, gesture.current.zoom * distance / gesture.current.pinch)) }));
        moved = true; return;
      }
      if (!gesture.current) return;
      const dx = event.clientX - gesture.current.x, dy = event.clientY - gesture.current.y;
      moved ||= Math.abs(dx) + Math.abs(dy) > 2;
      onCameraChangeRef.current?.(current => dragModeRef.current === 'pan' ? ({ ...current, panX: gesture.current.camera.panX + dx, panY: gesture.current.camera.panY + dy }) : ({ ...current, angle: gesture.current.camera.angle + dx * .45, panY: gesture.current.camera.panY + dy * .22 }));
    };
    const onUp = event => {
      if (!moved && pointerMap.current.size === 1) inspect(event);
      pointerMap.current.delete(event.pointerId); gesture.current = null;
    };
    const onWheel = event => { event.preventDefault(); onCameraChangeRef.current?.(current => ({ ...current, zoom: Math.max(.55, Math.min(2.3, current.zoom - event.deltaY * .001)) })); };
    renderer.domElement.addEventListener('pointerdown', onDown); renderer.domElement.addEventListener('pointermove', onMove); renderer.domElement.addEventListener('pointerup', onUp); renderer.domElement.addEventListener('pointercancel', onUp); renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement._imperiumCleanup = () => { renderer.domElement.removeEventListener('pointerdown', onDown); renderer.domElement.removeEventListener('pointermove', onMove); renderer.domElement.removeEventListener('pointerup', onUp); renderer.domElement.removeEventListener('pointercancel', onUp); renderer.domElement.removeEventListener('wheel', onWheel); };

    return () => {
      observer.disconnect(); renderer.domElement._imperiumCleanup?.();
      scene.traverse(object => { object.geometry?.dispose?.(); if (Array.isArray(object.material)) object.material.forEach(material => material.dispose()); else object.material?.dispose?.(); });
      renderer.dispose(); rendererRef.current = null; sceneRef.current = null; cameraRef.current = null; pointsRef.current = null; orientRef.current = null;
    };
  }, [history, metric, paths, showHistory, showFuture, showPaths, showPlanes, showParticles, lowPower, targetLevel, floorLevel, lastEquity]);

  useEffect(() => { orientRef.current?.(); }, [cameraState]);

  return <div className="three-equity-stage">
    <div ref={host} className="three-equity-canvas" aria-label="Interactive equity visualization" />
    <div className="three-y-axis" aria-hidden="true">{tickValues.map((value,index)=><span key={index} style={{top:`${15+index*16}%`}}>{valueText(value,metric)}</span>)}</div>
    <span className="three-axis-label history" title={`${firstDate} to ${lastDate}`}>HISTORY · {history.length} TRADES · {firstDate} → {lastDate}</span>
    <span className="three-axis-label future">+{paths[0]?.trail.length ? paths[0].trail.length - 1 : 50} TRADE HORIZON</span>
    <span className="three-axis-label depth">DEPTH · SIMULATION PATH INDEX</span>
    <span className="three-equity-current">CURRENT · {valueText(lastEquity,metric)}</span>
    {targetLevel != null && showPlanes && <span className="three-plane-label target">TARGET · {valueText(targetLevel, metric)}</span>}
    {floorLevel != null && showPlanes && <span className="three-plane-label floor">DRAWDOWN FLOOR · {valueText(floorLevel, metric)}</span>}
    {tooltip && <div className="three-tooltip" style={{ left: Math.min(68, Math.max(2, tooltip.x / Math.max(1, host.current?.clientWidth || 1) * 100)) + '%', top: Math.max(8, tooltip.y - 36) }}>{tooltip.text}</div>}
    <span className="three-controls-hint">Drag to rotate · two fingers to zoom · wheel to zoom</span>
  </div>;
}
