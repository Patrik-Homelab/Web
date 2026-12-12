<script lang="ts">
  import {
    ASTEROID_BELT,
    getDaysSinceJ2000,
    getPlanetLongitudeDeg,
    MOON_CONFIG,
    normalizeDegrees,
    PLANETS,
    SUN_CONFIG,
    type CelestialBodyInfo,
    type PlanetConfig,
    type SolarArticleLink
  } from '$/lib/solarSystem';
  import { getState } from '$/lib/state.svelte';
  import Icon from '$/components/utility/Icon.svelte';
  import { onMount } from 'svelte';

  interface Props {
    pointerX?: number; // normalized [-0.5, 0.5]
    pointerY?: number; // normalized [-0.5, 0.5]
    planetArticles?: Record<string, SolarArticleLink[]>;
  }

  let { pointerX = 0, pointerY = 0, planetArticles = {} }: Props = $props();

  const _state = getState();
  const currentLang = $derived((_state.selectedLang || 'cs') as 'cs' | 'en');

  let stageEl: HTMLDivElement;
  let sunEl: HTMLDivElement;
  let sceneCanvas: HTMLCanvasElement;

  // Interactive state
  let hoveredBody = $state<CelestialBodyInfo | null>(null);
  let tooltipX = $state(0);
  let tooltipY = $state(0);
  let tooltipBelow = $state(false);
  let isTooltipHovered = $state(false);
  let isTooltipPinned = $state(false);
  let leaveTimer: ReturnType<typeof setTimeout> | null = null;
  let isPaused = $state(false);
  let simSpeed = $state<1 | 5 | 10>(1);
  let isDragging = $state(false);
  let manualTiltOffset = $state(0);

  function getBodyArticles(bodyId: string): {
    articles: SolarArticleLink[];
    subLabel?: string;
  } {
    const direct = planetArticles[bodyId] ?? [];
    if (direct.length > 0) {
      return { articles: direct };
    }
    if (bodyId === 'earth' && (planetArticles['moon']?.length ?? 0) > 0) {
      return {
        articles: planetArticles['moon'],
        subLabel: currentLang === 'cs' ? '🌙 Měsíc' : '🌙 Moon'
      };
    }
    return { articles: [] };
  }

  function clearLeaveTimer() {
    if (leaveTimer) {
      clearTimeout(leaveTimer);
      leaveTimer = null;
    }
  }

  function scheduleClearHover() {
    clearLeaveTimer();
    if (isTooltipPinned) return;
    leaveTimer = setTimeout(() => {
      if (!isTooltipHovered && !isTooltipPinned) {
        hoveredBody = null;
      }
    }, 280);
  }

  const activeTooltipData = $derived(
    hoveredBody ? getBodyArticles(hoveredBody.id) : { articles: [] }
  );

  // Stored screen positions for hit-testing
  interface ScreenBody {
    info: CelestialBodyInfo;
    x: number;
    y: number;
    radius: number;
    isFront: boolean;
  }
  let screenBodies: ScreenBody[] = [];

  interface PlanetSprite {
    canvas: HTMLCanvasElement;
    halfSpanCss: number;
  }

  function resetView() {
    manualTiltOffset = 0;
    simSpeed = 1;
    isPaused = false;
  }

  function toggleSpeed() {
    if (simSpeed === 1) simSpeed = 5;
    else if (simSpeed === 5) simSpeed = 10;
    else simSpeed = 1;
  }

  onMount(() => {
    if (!stageEl || !sunEl || !sceneCanvas) return;

    const ctx = sceneCanvas.getContext('2d');
    if (!ctx) return;

    let width = 700;
    let height = 437.5;
    let sunRadius = 52;
    let dpr = 1;

    // Cached offscreen canvas for the static/semi-static orbit ellipses + solar corona
    const orbitCanvas = document.createElement('canvas');
    const orbitCtx = orbitCanvas.getContext('2d');
    let cachedRollRad = NaN;
    let cachedTiltRatio = NaN;
    let cachedAlterEgo = Boolean(_state.alterEgo);
    let orbitCacheDirty = true;

    // Pre-rendered planet sprites (eliminates all per-frame createRadialGradient & ring strokes)
    const planetSprites = new Map<string, PlanetSprite>();

    const buildPlanetSprites = () => {
      planetSprites.clear();
      const maxScale = 1.3;
      const spriteScale = dpr * maxScale;

      for (const planet of PLANETS) {
        const baseRadius = planet.sizePx / 2;
        const glowExtent = baseRadius * 1.85;
        const ringExtent = planet.rings ? planet.rings.rx + 4 : 0;
        const halfSpanCss = Math.ceil(Math.max(glowExtent, ringExtent) + 2);
        const pixelSize = Math.ceil(halfSpanCss * 2 * spriteScale);

        const sCanvas = document.createElement('canvas');
        sCanvas.width = pixelSize;
        sCanvas.height = pixelSize;
        const sCtx = sCanvas.getContext('2d');
        if (!sCtx) continue;

        sCtx.setTransform(
          spriteScale,
          0,
          0,
          spriteScale,
          halfSpanCss * spriteScale,
          halfSpanCss * spriteScale
        );

        // 1. Back Ring Arc (behind planet sphere)
        if (planet.rings) {
          drawPlanetRingHalf(sCtx, planet, true);
        }

        // 2. Atmosphere Glow (baked once!)
        sCtx.beginPath();
        sCtx.arc(0, 0, baseRadius * 1.8, 0, Math.PI * 2);
        const glowGrad = sCtx.createRadialGradient(
          0,
          0,
          baseRadius * 0.4,
          0,
          0,
          baseRadius * 1.8
        );
        glowGrad.addColorStop(0, planet.glowColor);
        glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
        sCtx.fillStyle = glowGrad;
        sCtx.fill();

        // 3. 3D Shaded Planet Sphere (baked once!)
        const sphereGrad = sCtx.createRadialGradient(
          -baseRadius * 0.32,
          -baseRadius * 0.32,
          baseRadius * 0.1,
          0,
          0,
          baseRadius
        );
        sphereGrad.addColorStop(0, planet.colors.light);
        sphereGrad.addColorStop(0.55, planet.colors.mid);
        sphereGrad.addColorStop(1, planet.colors.dark);

        sCtx.beginPath();
        sCtx.arc(0, 0, baseRadius, 0, Math.PI * 2);
        sCtx.fillStyle = sphereGrad;
        sCtx.fill();

        // Jupiter atmospheric bands
        if (planet.id === 'jupiter') {
          sCtx.save();
          sCtx.beginPath();
          sCtx.arc(0, 0, baseRadius, 0, Math.PI * 2);
          sCtx.clip();
          sCtx.fillStyle = 'rgba(120, 53, 15, 0.45)';
          sCtx.fillRect(
            -baseRadius,
            -baseRadius * 0.28,
            baseRadius * 2,
            baseRadius * 0.2
          );
          sCtx.fillRect(
            -baseRadius,
            baseRadius * 0.16,
            baseRadius * 2,
            baseRadius * 0.22
          );
          sCtx.restore();
        }

        // 4. Front Ring Arc (in front of planet sphere)
        if (planet.rings) {
          drawPlanetRingHalf(sCtx, planet, false);
        }

        planetSprites.set(planet.id, { canvas: sCanvas, halfSpanCss });
      }
    };

    function drawPlanetRingHalf(
      sCtx: CanvasRenderingContext2D,
      planet: PlanetConfig,
      isBack: boolean
    ) {
      if (!planet.rings) return;
      const { rx, ry, tiltDeg, outerColor, innerColor } = planet.rings;
      const startAngle = isBack ? Math.PI : 0;
      const endAngle = isBack ? 0 : Math.PI;

      sCtx.save();
      sCtx.rotate((tiltDeg * Math.PI) / 180);

      sCtx.beginPath();
      sCtx.ellipse(0, 0, rx, ry, 0, startAngle, endAngle);
      sCtx.strokeStyle = outerColor;
      sCtx.lineWidth = isBack ? 2.2 : 2.4;
      sCtx.stroke();

      if (innerColor) {
        sCtx.beginPath();
        sCtx.ellipse(0, 0, rx * 0.76, ry * 0.76, 0, startAngle, endAngle);
        sCtx.strokeStyle = innerColor;
        sCtx.lineWidth = isBack ? 1.4 : 1.5;
        sCtx.stroke();
      }
      sCtx.restore();
    }

    const updateOrbitCache = (
      rollRad: number,
      tiltRatio: number,
      isAlterEgo: boolean
    ) => {
      if (!orbitCtx) return;
      cachedRollRad = rollRad;
      cachedTiltRatio = tiltRatio;
      cachedAlterEgo = isAlterEgo;
      orbitCacheDirty = false;

      orbitCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      orbitCtx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;

      // Clip out the central Sun portrait circle for the back orbit arcs
      orbitCtx.save();
      orbitCtx.beginPath();
      orbitCtx.rect(0, 0, width, height);
      orbitCtx.arc(cx, cy, sunRadius, 0, Math.PI * 2, true);
      orbitCtx.clip('evenodd');

      // Back Orbit Arcs (dashed, behind Sun)
      for (const planet of PLANETS) {
        const rx = (planet.orbitPct / 100) * (width / 2);
        const ry = rx * tiltRatio;

        orbitCtx.save();
        orbitCtx.translate(cx, cy);
        orbitCtx.rotate(rollRad);
        orbitCtx.beginPath();
        orbitCtx.ellipse(0, 0, rx, ry, 0, Math.PI, 0);
        orbitCtx.setLineDash([4, 6]);
        orbitCtx.strokeStyle = isAlterEgo
          ? 'rgba(216, 180, 254, 0.2)'
          : 'rgba(255, 255, 255, 0.14)';
        orbitCtx.lineWidth = 1.2;
        orbitCtx.stroke();
        orbitCtx.restore();
      }
      orbitCtx.restore();

      // Front Orbit Arcs (luminous, in front of Sun)
      for (const planet of PLANETS) {
        const rx = (planet.orbitPct / 100) * (width / 2);
        const ry = rx * tiltRatio;

        orbitCtx.save();
        orbitCtx.translate(cx, cy);
        orbitCtx.rotate(rollRad);

        // Dark contrast under-stroke to pop over portrait
        orbitCtx.beginPath();
        orbitCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI);
        orbitCtx.setLineDash([]);
        orbitCtx.strokeStyle = isAlterEgo
          ? 'rgba(15, 5, 28, 0.8)'
          : 'rgba(2, 6, 23, 0.75)';
        orbitCtx.lineWidth = 3.6;
        orbitCtx.stroke();

        // High-contrast luminous front orbit line
        const frontGrad = orbitCtx.createLinearGradient(-rx, 0, rx, 0);
        if (isAlterEgo) {
          frontGrad.addColorStop(0, 'rgba(192, 132, 252, 0.22)');
          frontGrad.addColorStop(0.25, 'rgba(232, 121, 249, 0.78)');
          frontGrad.addColorStop(0.5, 'rgba(244, 114, 182, 0.95)');
          frontGrad.addColorStop(0.75, 'rgba(232, 121, 249, 0.78)');
          frontGrad.addColorStop(1, 'rgba(192, 132, 252, 0.22)');
        } else {
          frontGrad.addColorStop(0, 'rgba(255, 255, 255, 0.2)');
          frontGrad.addColorStop(0.25, 'rgba(254, 240, 138, 0.75)');
          frontGrad.addColorStop(0.5, 'rgba(253, 224, 71, 0.95)');
          frontGrad.addColorStop(0.75, 'rgba(254, 240, 138, 0.75)');
          frontGrad.addColorStop(1, 'rgba(255, 255, 255, 0.2)');
        }

        orbitCtx.beginPath();
        orbitCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI);
        orbitCtx.strokeStyle = frontGrad;
        orbitCtx.lineWidth = 1.6;
        orbitCtx.stroke();
        orbitCtx.restore();
      }
    };

    const resize = () => {
      width = stageEl.clientWidth || 700;
      height = stageEl.clientHeight || 437.5;
      sunRadius = Math.max(36, (sunEl.offsetWidth || 80) / 2);
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      sceneCanvas.width = Math.floor(width * dpr);
      sceneCanvas.height = Math.floor(height * dpr);
      orbitCanvas.width = Math.floor(width * dpr);
      orbitCanvas.height = Math.floor(height * dpr);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildPlanetSprites();
      orbitCacheDirty = true;
    };

    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(stageEl);

    let isVisible = true;
    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    intersectionObserver.observe(stageEl);

    const handleVisibilityChange = () => {
      isVisible = !document.hidden;
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const prefersReducedMotionQuery = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    );

    let rafId = 0;
    let ambientSeconds = 0;
    let smoothX = 0;
    let smoothY = 0;
    let lastTime = performance.now();
    let lastDrawTime = 0;
    const epochMs = Date.now();
    const daysSinceJ2000 = getDaysSinceJ2000(epochMs);

    // Target ~36 FPS: silky orbital motion while cutting mobile GPU load
    const minFrameInterval = 1000 / 36;

    const drawPlanetPass = (
      isFrontPass: boolean,
      cx: number,
      cy: number,
      tiltRatio: number,
      cosRoll: number,
      sinRoll: number
    ) => {
      // 1. Asteroid belt particles
      ctx.fillStyle = _state.alterEgo
        ? 'rgba(245, 208, 254, 0.48)'
        : 'rgba(254, 243, 199, 0.42)';
      ctx.beginPath();
      for (const rock of ASTEROID_BELT) {
        const deg = normalizeDegrees(
          rock.angleDeg - ambientSeconds * rock.speedDegPerSec
        );
        const rad = (-deg * Math.PI) / 180;
        const sinVal = Math.sin(rad);
        if (sinVal >= 0 !== isFrontPass) continue;

        const cosVal = Math.cos(rad);
        const rx = (rock.radiusPct / 100) * (width / 2);
        const ry = rx * tiltRatio;

        const unX = cosVal * rx;
        const unY = sinVal * ry;
        const x = cx + unX * cosRoll - unY * sinRoll;
        const y = cy + unX * sinRoll + unY * cosRoll;
        const r = (rock.sizePx / 2) * (1 + 0.22 * sinVal);

        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();

      // 2. Planets & Moons
      for (const planet of PLANETS) {
        const longitudeDeg = getPlanetLongitudeDeg(
          planet,
          daysSinceJ2000,
          ambientSeconds
        );
        const rad = (-longitudeDeg * Math.PI) / 180;
        const sinVal = Math.sin(rad);
        if (sinVal >= 0 !== isFrontPass) continue;

        const cosVal = Math.cos(rad);
        const rx = (planet.orbitPct / 100) * (width / 2);
        const ry = rx * tiltRatio;

        const unX = cosVal * rx;
        const unY = sinVal * ry;
        const x = cx + unX * cosRoll - unY * sinRoll;
        const y = cy + unX * sinRoll + unY * cosRoll;

        const depthScale = 1 + 0.25 * sinVal;
        const depthOpacity = 0.75 + 0.25 * sinVal;

        // Register screen coordinates for hit testing
        screenBodies.push({
          info: planet,
          x,
          y,
          radius: (planet.sizePx / 2) * depthScale,
          isFront: isFrontPass
        });

        ctx.globalAlpha = depthOpacity;

        // Back Moons
        if (planet.moons) {
          for (const moon of planet.moons) {
            const moonDeg = normalizeDegrees(
              moon.initialPhaseDeg -
                ambientSeconds * (360 / Math.max(3, moon.periodDays * 0.35))
            );
            const moonRad = (moonDeg * Math.PI) / 180;
            const moonSin = Math.sin(moonRad);
            if (moonSin < 0) {
              const mX = x + Math.cos(moonRad) * moon.radiusPx * depthScale;
              const mY = y + moonSin * moon.radiusPx * 0.45 * depthScale;
              const mRadius = (moon.sizePx / 2) * depthScale;

              if (moon.id === 'moon') {
                screenBodies.push({
                  info: MOON_CONFIG,
                  x: mX,
                  y: mY,
                  radius: mRadius,
                  isFront: false
                });
              }

              ctx.beginPath();
              ctx.arc(mX, mY, mRadius, 0, Math.PI * 2);
              ctx.fillStyle = moon.color;
              ctx.fill();
            }
          }
        }

        // Draw Interactive Hover Reticle Halo
        const isHovered = hoveredBody?.id === planet.id;

        if (isHovered) {
          ctx.save();
          ctx.beginPath();
          const haloRadius = Math.max(14, (planet.sizePx / 2) * depthScale + 8);
          ctx.arc(x, y, haloRadius, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([2, 3]);
          ctx.stroke();

          // Outer pulse glow
          ctx.beginPath();
          ctx.arc(x, y, haloRadius * 1.35, 0, Math.PI * 2);
          ctx.strokeStyle = planet.glowColor;
          ctx.lineWidth = 1;
          ctx.setLineDash([]);
          ctx.stroke();
          ctx.restore();
        }

        // Pre-rendered Planet Sprite
        const sprite = planetSprites.get(planet.id);
        if (sprite) {
          const drawHalf = sprite.halfSpanCss * depthScale;
          ctx.drawImage(
            sprite.canvas,
            x - drawHalf,
            y - drawHalf,
            drawHalf * 2,
            drawHalf * 2
          );
        }

        // Front Moons
        if (planet.moons) {
          for (const moon of planet.moons) {
            const moonDeg = normalizeDegrees(
              moon.initialPhaseDeg -
                ambientSeconds * (360 / Math.max(3, moon.periodDays * 0.35))
            );
            const moonRad = (moonDeg * Math.PI) / 180;
            const moonSin = Math.sin(moonRad);
            if (moonSin >= 0) {
              const mX = x + Math.cos(moonRad) * moon.radiusPx * depthScale;
              const mY = y + moonSin * moon.radiusPx * 0.45 * depthScale;
              const mRadius = (moon.sizePx / 2) * depthScale;

              if (moon.id === 'moon') {
                screenBodies.push({
                  info: MOON_CONFIG,
                  x: mX,
                  y: mY,
                  radius: mRadius,
                  isFront: true
                });
              }

              ctx.beginPath();
              ctx.arc(mX, mY, mRadius, 0, Math.PI * 2);
              ctx.fillStyle = moon.color;
              ctx.fill();
            }
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);

      if (!isVisible) {
        lastTime = now;
        return;
      }

      const elapsedSinceDraw = now - lastDrawTime;
      if (elapsedSinceDraw < minFrameInterval) {
        return;
      }

      const dt = Math.min(0.08, (now - lastTime) / 1000);
      lastTime = now;
      lastDrawTime = now;

      // Advance time only if not paused and not reading a body's article links
      const lockMotion =
        isPaused ||
        isTooltipHovered ||
        isTooltipPinned ||
        (hoveredBody !== null && getBodyArticles(hoveredBody.id).articles.length > 0);

      if (!lockMotion) {
        ambientSeconds += dt * simSpeed;
      }

      const prefersReducedMotion = prefersReducedMotionQuery.matches;
      const targetX = prefersReducedMotion ? 0 : pointerX;
      const targetY = prefersReducedMotion ? 0 : pointerY;
      smoothX += (targetX - smoothX) * 0.08;
      smoothY += (targetY - smoothY) * 0.08;

      const cx = width / 2;
      const cy = height / 2;

      const tiltRatio = Math.max(
        0.18,
        Math.min(0.55, 0.36 - smoothY * 0.05 + manualTiltOffset)
      );
      const rollDeg = -9 + smoothX * 4.5;
      const rollRad = (rollDeg * Math.PI) / 180;
      const cosRoll = Math.cos(rollRad);
      const sinRoll = Math.sin(rollRad);

      // Rebuild cached orbit layer when tilt/roll or theme changes
      const isAlterEgo = Boolean(_state.alterEgo);
      if (
        orbitCacheDirty ||
        isAlterEgo !== cachedAlterEgo ||
        Math.abs(rollRad - cachedRollRad) > 0.0015 ||
        Math.abs(tiltRatio - cachedTiltRatio) > 0.0015
      ) {
        updateOrbitCache(rollRad, tiltRatio, isAlterEgo);
      }

      ctx.clearRect(0, 0, width, height);

      // Reset screen coordinates before passes
      screenBodies = [
        {
          info: SUN_CONFIG,
          x: cx,
          y: cy,
          radius: sunRadius,
          isFront: true
        }
      ];

      // 1. Blit pre-rendered back + front orbit ellipses (masked around Sun)
      ctx.drawImage(orbitCanvas, 0, 0, width, height);

      // 2. Back-half asteroids & planets
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.arc(cx, cy, sunRadius, 0, Math.PI * 2, true);
      ctx.clip('evenodd');
      drawPlanetPass(false, cx, cy, tiltRatio, cosRoll, sinRoll);
      ctx.restore();

      // Highlight Sun if hovered
      if (hoveredBody?.id === 'sun') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, sunRadius + 6, 0, Math.PI * 2);
        ctx.strokeStyle = isAlterEgo
          ? 'rgba(244, 114, 182, 0.95)'
          : 'rgba(253, 224, 71, 0.9)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.restore();
      }

      // 3. Front-half asteroids & planets
      drawPlanetPass(true, cx, cy, tiltRatio, cosRoll, sinRoll);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  });

  // Pointer Interaction Handlers (Hover, Tap, Drag to Rotate)
  let dragStartY = 0;
  let didDrag = false;

  function findBodyAtPoint(clientX: number, clientY: number): CelestialBodyInfo | null {
    if (!stageEl) return null;
    const rect = stageEl.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    // Check Moon & planets first (top priority, Moon checked with tighter radius)
    for (let i = screenBodies.length - 1; i >= 0; i--) {
      const body = screenBodies[i];
      if (body.info.id === 'sun') continue;
      const hitRadius =
        body.info.id === 'moon'
          ? Math.max(10, body.radius + 6)
          : Math.max(16, body.radius + 10);
      const dist = Math.hypot(x - body.x, y - body.y);
      if (dist <= hitRadius) {
        return body.info;
      }
    }

    // Check central Sun
    const sunBody = screenBodies.find((b) => b.info.id === 'sun');
    if (sunBody) {
      const dist = Math.hypot(x - sunBody.x, y - sunBody.y);
      if (dist <= sunBody.radius + 6) {
        return SUN_CONFIG;
      }
    }

    return null;
  }

  function updateTooltipAnchor(body: CelestialBodyInfo) {
    if (!stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    const match = screenBodies.find((b) => b.info.id === body.id);
    if (match) {
      const clampedX = Math.max(95, Math.min(rect.width - 95, match.x));
      const placeBelow = match.y < 150;
      tooltipBelow = placeBelow;
      tooltipX = clampedX;
      tooltipY = placeBelow ? match.y + match.radius + 10 : match.y - match.radius - 10;
    }
  }

  function handlePointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    isDragging = true;
    didDrag = false;
    dragStartY = e.clientY;
  }

  function handlePointerMove(e: PointerEvent) {
    if (!stageEl) return;

    if (isDragging) {
      const dy = e.clientY - dragStartY;
      if (Math.abs(dy) > 3) {
        didDrag = true;
        manualTiltOffset = Math.max(-0.16, Math.min(0.2, manualTiltOffset + dy * 0.0016));
        dragStartY = e.clientY;
      }
      return;
    }

    if (isTooltipPinned || isTooltipHovered) return;

    const hit = findBodyAtPoint(e.clientX, e.clientY);
    if (hit) {
      clearLeaveTimer();
      hoveredBody = hit;
      updateTooltipAnchor(hit);
    } else if (hoveredBody) {
      scheduleClearHover();
    }
  }

  function handlePointerUp(e: PointerEvent) {
    const wasDragging = didDrag;
    isDragging = false;
    didDrag = false;
    if (wasDragging) return;

    const hit = findBodyAtPoint(e.clientX, e.clientY);
    if (hit && getBodyArticles(hit.id).articles.length > 0) {
      clearLeaveTimer();
      if (isTooltipPinned && hoveredBody?.id === hit.id) {
        isTooltipPinned = false;
        hoveredBody = null;
      } else {
        hoveredBody = hit;
        isTooltipPinned = true;
        updateTooltipAnchor(hit);
      }
    } else if (isTooltipPinned) {
      isTooltipPinned = false;
      hoveredBody = null;
    }
  }

  function handlePointerLeave() {
    isDragging = false;
    if (!isTooltipHovered && !isTooltipPinned) {
      scheduleClearHover();
    }
  }
</script>

<div class="flex flex-col items-center">
  <!-- Interactive 2.5D Solar System Container -->
  <div
    bind:this={stageEl}
    role="region"
    aria-label="Interactive 2.5D Solar System"
    onpointerdown={handlePointerDown}
    onpointermove={handlePointerMove}
    onpointerup={handlePointerUp}
    onpointerleave={handlePointerLeave}
    class="relative flex aspect-[16/10] w-[350px] max-w-[96vw] touch-none items-center justify-center select-none sm:w-[560px] md:w-[680px] xl:w-[740px] {isDragging
      ? 'cursor-grabbing'
      : 'cursor-ns-resize'}"
  >
    <!-- 1. CENTRAL SOLAR CORE / SUN PORTRAIT (z-10) -->
    <div
      bind:this={sunEl}
      class="pointer-events-none relative z-10 flex h-[80px] w-[80px] items-center justify-center rounded-full sm:h-[105px] sm:w-[105px] md:h-[120px] md:w-[120px]"
    >
      <div
        class={[
          'relative h-full w-full overflow-hidden rounded-full border-2 bg-slate-900 transition-all duration-500',
          _state.alterEgo
            ? 'border-fuchsia-300/90 shadow-[0_0_45px_8px_rgba(236,72,153,0.55),0_0_95px_22px_rgba(147,51,234,0.4)]'
            : 'border-amber-200/80 shadow-[0_0_45px_8px_rgba(251,191,36,0.45),0_0_90px_20px_rgba(234,88,12,0.25)]'
        ].join(' ')}
      >
        {#if _state.alterEgo}
          <picture>
            <source
              srcset="/images/AlterEgo-400.webp 400w, /images/AlterEgo-800.webp 800w"
              type="image/webp"
              sizes="(max-width: 640px) 160px, 300px"
            />
            <source
              srcset="/images/AlterEgo-400.jpg 400w, /images/AlterEgo-800.jpg 800w"
              type="image/jpeg"
              sizes="(max-width: 640px) 160px, 300px"
            />
            <img
              src="/images/AlterEgo-400.jpg"
              alt="Patrik Mintěl Alter Ego Profile"
              loading="eager"
              decoding="async"
              width="120"
              height="120"
              class="h-full w-full object-cover object-center"
            />
          </picture>
        {:else}
          <picture>
            <source
              srcset="/images/Image-400.webp 400w, /images/Image-800.webp 800w"
              type="image/webp"
              sizes="(max-width: 640px) 160px, 300px"
            />
            <source
              srcset="/images/Image-400.jpg 400w, /images/Image-800.jpg 800w"
              type="image/jpeg"
              sizes="(max-width: 640px) 160px, 300px"
            />
            <img
              src="/images/Image-400.jpg"
              alt="Patrik Mintěl Profile"
              loading="eager"
              decoding="async"
              fetchpriority="high"
              width="120"
              height="120"
              class="h-full w-full object-cover object-center"
            />
          </picture>
        {/if}
      </div>
    </div>

    <!-- 2. SINGLE COMPOSITED SOLAR SYSTEM CANVAS (z-20) -->
    <canvas
      bind:this={sceneCanvas}
      class="pointer-events-none absolute inset-0 z-20 h-full w-full"
    ></canvas>

    <!-- 3. INTERACTIVE FLOATING HOVER TOOLTIP WITH GALLERY LINKS -->
    {#if hoveredBody && !isDragging}
      <div
        role="tooltip"
        onpointerdown={(e) => e.stopPropagation()}
        onpointerup={(e) => e.stopPropagation()}
        onpointerenter={() => {
          clearLeaveTimer();
          isTooltipHovered = true;
        }}
        onpointerleave={() => {
          isTooltipHovered = false;
          scheduleClearHover();
        }}
        class={[
          'absolute z-50 flex -translate-x-1/2 flex-col gap-1.5 rounded-2xl border border-white/15 bg-slate-950/95 px-3.5 py-2 text-xs text-white shadow-2xl backdrop-blur-xl transition-all duration-150',
          tooltipBelow ? 'translate-y-0' : '-translate-y-full',
          activeTooltipData.articles.length > 0
            ? 'pointer-events-auto max-w-[260px] min-w-[200px]'
            : 'pointer-events-none items-center rounded-full px-3 py-1'
        ].join(' ')}
        style="left: {tooltipX}px; top: {tooltipY}px;"
      >
        <div class="flex items-center justify-between gap-2 font-mono font-bold">
          <span>{hoveredBody.name[currentLang]}</span>
          {#if activeTooltipData.subLabel}
            <span class="text-primary text-[10px] font-semibold">
              {activeTooltipData.subLabel}
            </span>
          {/if}
        </div>

        {#if activeTooltipData.articles.length > 0}
          <div class="flex flex-col gap-1 border-t border-white/10 pt-1.5">
            {#each activeTooltipData.articles.slice(0, 4) as article (article.id)}
              <a
                href="/{currentLang}/gallery/{article.id}"
                class="group hover:bg-primary/15 hover:text-primary flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-200 transition-colors"
              >
                <span class="truncate">{article.title}</span>
                <span
                  class="text-text-muted flex shrink-0 items-center gap-1 font-mono text-[10px]"
                >
                  {article.year}
                  <Icon
                    name="bi-arrow-right"
                    class="text-primary text-[10px] transition-transform group-hover:translate-x-0.5"
                  />
                </span>
              </a>
            {/each}
            {#if activeTooltipData.articles.length > 4}
              <a
                href="/{currentLang}/gallery"
                class="text-primary px-2 pt-0.5 text-[10px] font-bold hover:underline"
              >
                +{activeTooltipData.articles.length - 4}
                {currentLang === 'cs' ? 'dalších v galerii →' : 'more in gallery →'}
              </a>
            {/if}
          </div>
        {/if}
      </div>
    {/if}

    <!-- 4. CONTROLS STRIP (Play/Pause, Speed, Reset view) -->
    <div
      class="absolute right-2 bottom-2 z-30 flex items-center gap-1 rounded-full border border-white/10 bg-slate-950/70 p-1 shadow-lg backdrop-blur-md"
    >
      <button
        type="button"
        onclick={(e) => {
          e.stopPropagation();
          isPaused = !isPaused;
        }}
        title={isPaused ? 'Spustit simulaci' : 'Pozastavit simulaci'}
        aria-label="Pause/Resume simulation"
        class="text-text-muted hover:text-text flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/10"
      >
        <Icon name={isPaused ? 'bi-play-fill' : 'bi-pause-fill'} class="text-sm" />
      </button>

      <button
        type="button"
        onclick={(e) => {
          e.stopPropagation();
          toggleSpeed();
        }}
        title="Rychlost simulace"
        class="text-text-muted hover:text-text px-2 py-0.5 font-mono text-[11px] font-bold transition-colors hover:bg-white/10"
      >
        {simSpeed}x
      </button>

      <button
        type="button"
        onclick={(e) => {
          e.stopPropagation();
          resetView();
        }}
        title="Resetovat pohled"
        aria-label="Reset view"
        class="text-text-muted hover:text-text flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/10"
      >
        <Icon name="bi-arrow-counterclockwise" class="text-xs" />
      </button>
    </div>
  </div>
</div>
