'use client';

import { Component, Suspense, lazy, useEffect, useRef, useState } from 'react';
import Image from 'next/image';

const Spline = lazy(() => import('@splinetool/react-spline'));

class SplineErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

function createAccuratePointerMove(point) {
  const evt = new PointerEvent('pointermove', {
    clientX: point.clientX,
    clientY: point.clientY,
    pointerType: 'mouse',
    bubbles: true,
    cancelable: false,
  });

  // Synthetic PointerEvents in Chromium leave pageX/pageY equal to clientX/clientY
  // without scroll offsets; Spline's updateRaycaster reads pageX/pageY directly.
  Object.defineProperties(evt, {
    pageX: { value: point.pageX, configurable: true },
    pageY: { value: point.pageY, configurable: true },
  });

  return evt;
}

function HeroLoadingPoster() {
  return (
    <div className="spline-loading-poster" aria-hidden="true">
      <Image
        className="spline-loading-poster-image"
        src="/site-visuals/robot-loader-light.webp"
        alt=""
        width={768}
        height={768}
        sizes="(min-width: 900px) 31rem, (max-width: 719px) calc(100vw - 1.5rem), calc(100vw - 2rem)"
        priority
        draggable={false}
      />
    </div>
  );
}

export function InteractiveRobotSpline({ scene, className, style }) {
  const containerRef = useRef(null);
  const splineAppRef = useRef(null);
  const hasActivatedRef = useRef(false);
  const inViewportRef = useRef(false);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);

  const syncPlayback = () => {
    const app = splineAppRef.current;
    if (!app) return;

    const shouldPlay =
      inViewportRef.current && document.visibilityState === 'visible';

    try {
      if (shouldPlay) {
        if (app.isStopped) app.play();
      } else if (!app.isStopped) {
        app.stop();
      }
    } catch {
      // Ignore runtime pause/resume errors during teardown.
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    const connection =
      navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const constrainedConnection =
      Boolean(connection?.saveData) || ['slow-2g', '2g'].includes(connection?.effectiveType);

    if (!container || reducedMotion || constrainedConnection) {
      return undefined;
    }

    let idleHandle;
    let timerHandle;
    let touchFrameId = null;
    let pendingTouch = null;
    let pageReady = document.readyState === 'complete';
    let pageVisible = document.visibilityState === 'visible';

    const cancelScheduledLoad = () => {
      if (idleHandle && 'cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleHandle);
      }
      if (timerHandle) {
        window.clearTimeout(timerHandle);
      }
      idleHandle = undefined;
      timerHandle = undefined;
    };

    const activate = () => {
      if (hasActivatedRef.current) {
        return;
      }

      hasActivatedRef.current = true;
      cancelScheduledLoad();
      setShouldLoad(true);
    };

    const scheduleLoad = () => {
      if (
        hasActivatedRef.current ||
        !pageReady ||
        !pageVisible ||
        !inViewportRef.current ||
        idleHandle ||
        timerHandle
      ) {
        return;
      }

      if ('requestIdleCallback' in window) {
        idleHandle = window.requestIdleCallback(activate, { timeout: 2200 });
      } else {
        timerHandle = window.setTimeout(activate, 1000);
      }
    };

    const handlePageReady = () => {
      pageReady = true;
      scheduleLoad();
    };

    const handleVisibilityChange = () => {
      pageVisible = document.visibilityState === 'visible';
      if (pageVisible) scheduleLoad();
      else cancelScheduledLoad();
      syncPlayback();
    };

    const refreshCanvasRect = () => {
      const app = splineAppRef.current;
      if (!app?.canvas || !app?._eventManager?.eventContext) return;
      try {
        app._eventManager.eventContext.domRect = app.canvas.getBoundingClientRect();
      } catch {
        // Ignore if Spline internals change.
      }
    };

    // Forward touch taps and drags with exact scrolled pageX/pageY coordinates so
    // Spline's LookAt raycaster tracks fingers smoothly like desktop mouse hover.
    const flushTouchPointer = () => {
      touchFrameId = null;
      const point = pendingTouch;
      pendingTouch = null;
      const app = splineAppRef.current;
      if (!point || !inViewportRef.current || !app || app.isStopped) return;

      try {
        const target = app.canvas || container;
        target.dispatchEvent(createAccuratePointerMove(point));
        app.requestRender?.();
      } catch {
        // Ignore PointerEvent issues on unsupported browsers.
      }
    };

    const handleTouchStart = (event) => {
      if (!inViewportRef.current) return;
      const touch = event.touches?.[0];
      if (!touch) return;

      activate();
      refreshCanvasRect();
      pendingTouch = {
        clientX: touch.clientX,
        clientY: touch.clientY,
        pageX: touch.pageX,
        pageY: touch.pageY,
      };
      if (touchFrameId === null) {
        touchFrameId = window.requestAnimationFrame(flushTouchPointer);
      }
    };

    const handleTouchMove = (event) => {
      if (!inViewportRef.current) return;
      const touch = event.touches?.[0];
      if (!touch) return;

      pendingTouch = {
        clientX: touch.clientX,
        clientY: touch.clientY,
        pageX: touch.pageX,
        pageY: touch.pageY,
      };
      if (touchFrameId === null) {
        touchFrameId = window.requestAnimationFrame(flushTouchPointer);
      }
    };

    const observer =
      'IntersectionObserver' in window
        ? new IntersectionObserver(
            ([entry]) => {
              inViewportRef.current = entry.isIntersecting;
              if (inViewportRef.current) {
                scheduleLoad();
                refreshCanvasRect();
              } else {
                cancelScheduledLoad();
              }
              syncPlayback();
            },
            { rootMargin: '120px 0px', threshold: 0.01 },
          )
        : null;

    if (observer) {
      observer.observe(container);
    } else {
      inViewportRef.current = true;
    }

    if (pageReady) scheduleLoad();
    else window.addEventListener('load', handlePageReady, { once: true });

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    container.addEventListener('pointerenter', activate, { passive: true });
    container.addEventListener('pointerdown', activate, { passive: true });

    return () => {
      cancelScheduledLoad();
      if (touchFrameId !== null) window.cancelAnimationFrame(touchFrameId);
      observer?.disconnect();
      window.removeEventListener('load', handlePageReady);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('pointerenter', activate);
      container.removeEventListener('pointerdown', activate);
      splineAppRef.current = null;
    };
  }, []);

  const handleSplineLoad = (splineApp) => {
    splineAppRef.current = splineApp;
    try {
      if (splineApp?.canvas && splineApp?._eventManager?.eventContext) {
        splineApp._eventManager.eventContext.domRect = splineApp.canvas.getBoundingClientRect();
      }
    } catch {
      // Ignore if Spline internals change.
    }
    setSceneReady(true);
    syncPlayback();
  };

  return (
    <div
      ref={containerRef}
      className={`spline-deferred-shell${sceneReady ? ' is-loaded' : ''}`}
      aria-hidden="true"
    >
      <HeroLoadingPoster />
      {shouldLoad ? (
        <SplineErrorBoundary onError={() => setSceneReady(false)}>
          <Suspense fallback={null}>
            <Spline
              scene={scene}
              renderOnDemand
              className={`spline-container ${className || ''}`}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', ...style }}
              onLoad={handleSplineLoad}
            />
          </Suspense>
        </SplineErrorBoundary>
      ) : null}
    </div>
  );
}
