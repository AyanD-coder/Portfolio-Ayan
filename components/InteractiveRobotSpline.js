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
  const scrollingRef = useRef(false);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);

  const syncPlayback = () => {
    const app = splineAppRef.current;
    if (!app) return;

    const shouldPlay =
      inViewportRef.current &&
      !scrollingRef.current &&
      document.visibilityState === 'visible';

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
    let scrollResumeTimer;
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

    const handleScroll = () => {
      scrollingRef.current = true;
      if (splineAppRef.current && !splineAppRef.current.isStopped) {
        try {
          splineAppRef.current.stop();
        } catch {
          // Ignore runtime errors during scroll pause.
        }
      }

      if (scrollResumeTimer) window.clearTimeout(scrollResumeTimer);
      scrollResumeTimer = window.setTimeout(() => {
        scrollingRef.current = false;
        syncPlayback();
        scheduleLoad();
      }, 160);
    };

    const observer =
      'IntersectionObserver' in window
        ? new IntersectionObserver(
            ([entry]) => {
              inViewportRef.current = entry.isIntersecting;
              if (inViewportRef.current) scheduleLoad();
              else cancelScheduledLoad();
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
    window.addEventListener('scroll', handleScroll, { passive: true });
    container.addEventListener('pointerenter', activate, { passive: true });
    container.addEventListener('pointerdown', activate, { passive: true });

    return () => {
      cancelScheduledLoad();
      if (scrollResumeTimer) window.clearTimeout(scrollResumeTimer);
      observer?.disconnect();
      window.removeEventListener('load', handlePageReady);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('scroll', handleScroll);
      container.removeEventListener('pointerenter', activate);
      container.removeEventListener('pointerdown', activate);
      splineAppRef.current = null;
    };
  }, []);

  const handleSplineLoad = (splineApp) => {
    splineAppRef.current = splineApp;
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
