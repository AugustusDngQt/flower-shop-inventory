'use client'

import { useId, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import styles from './page-loader.module.css'

type PageLoaderProps = {
  as?: 'main' | 'div'
  message?: string
  caption?: string
  variant?: 'fullscreen' | 'content'
  className?: string
  portal?: boolean
}

type LoaderClockState = {
  epoch: number | null
  lastActiveAt: number
  hasMountedOnce: boolean
}

const loaderClock: LoaderClockState = {
  epoch: null,
  lastActiveAt: 0,
  hasMountedOnce: false,
}

const subscribeToPortalTarget = () => () => {}

/**
 * Full-page or content-area botanical dual-ring loader with the JM monogram.
 * Synchronizes CSS animation phase across sequential Suspense boundaries so only status copy changes.
 */
export function PageLoader({
  as = 'div',
  message = 'Đang mở không gian quản lý…',
  caption = 'Mỗi ngày cùng hoa tươi',
  variant = 'fullscreen',
  className,
  portal = true,
}: PageLoaderProps) {
  const uid = useId().replace(/:/g, '')
  const rootRef = useRef<HTMLElement | null>(null)
  const portalTarget = useSyncExternalStore(
    subscribeToPortalTarget,
    () => variant === 'fullscreen' && portal ? document.body : null,
    () => null,
  )
  const roseGradId = `jmRoseSweep-${uid}`
  const sageGradId = `jmSageSweep-${uid}`
  const Tag = as
  const rootClass = [
    styles.stage,
    variant === 'content' ? styles.content : styles.fullscreen,
    className,
  ]
    .filter(Boolean)
    .join(' ')

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return

    const now = performance.now()
    const anims = typeof root.getAnimations === 'function' ? root.getAnimations({ subtree: true }) : []
    const existingTime = Number(anims[0]?.currentTime ?? 0)

    if (loaderClock.epoch !== null && now - loaderClock.lastActiveAt < 1500) {
      const elapsed = Math.max(0, now - loaderClock.epoch)
      root.style.setProperty('--loader-phase', `-${elapsed.toFixed(1)}ms`)
    } else if (existingTime > 30) {
      loaderClock.epoch = now - existingTime
    } else if (!loaderClock.hasMountedOnce) {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
      const responseStart = nav?.responseStart ?? 0
      if (responseStart > 0 && now - responseStart < 5000) {
        const elapsed = Math.max(0, now - responseStart)
        loaderClock.epoch = responseStart
        root.style.setProperty('--loader-phase', `-${elapsed.toFixed(1)}ms`)
      } else {
        loaderClock.epoch = now
      }
    } else {
      loaderClock.epoch = now
    }

    loaderClock.hasMountedOnce = true
    loaderClock.lastActiveAt = now

    const timer = window.setInterval(() => {
      loaderClock.lastActiveAt = performance.now()
    }, 150)

    return () => {
      window.clearInterval(timer)
      loaderClock.lastActiveAt = performance.now()
    }
  }, [])

  const loader = (
    <Tag
      ref={(node) => {
        rootRef.current = node
      }}
      aria-busy="true"
      aria-live="polite"
      className={rootClass}
    >
      <section aria-label={message} className={styles.core}>
        <div className={styles.orbitStage}>
          <svg aria-hidden="true" className={styles.ringsSvg} fill="none" viewBox="0 0 200 200">
            <defs>
              <linearGradient id={roseGradId} x1="0%" x2="100%" y1="0%" y2="100%">
                <stop offset="0%" stopColor="var(--loader-pink)" stopOpacity="0.98" />
                <stop offset="55%" stopColor="var(--loader-pink)" stopOpacity="0.72" />
                <stop offset="100%" stopColor="var(--loader-pink-soft)" stopOpacity="0" />
              </linearGradient>
              <linearGradient id={sageGradId} x1="100%" x2="0%" y1="0%" y2="100%">
                <stop offset="0%" stopColor="var(--loader-sage)" stopOpacity="0.95" />
                <stop offset="70%" stopColor="var(--loader-sage)" stopOpacity="0.32" />
                <stop offset="100%" stopColor="var(--loader-sage)" stopOpacity="0" />
              </linearGradient>
            </defs>

            <circle cx="100" cy="100" r="85" stroke="color-mix(in srgb, var(--loader-pink), transparent 78%)" strokeWidth="1.5" />
            <circle cx="100" cy="100" r="67" stroke="color-mix(in srgb, var(--loader-sage), transparent 80%)" strokeWidth="1.25" />

            <g className={styles.ringOuterGroup}>
              <circle
                cx="100"
                cy="100"
                r="85"
                stroke={`url(#${roseGradId})`}
                strokeDasharray="168 366"
                strokeLinecap="round"
                strokeWidth="3.2"
                transform="rotate(-90 100 100)"
              />
              <circle cx="100" cy="15" fill="var(--loader-pink)" r="4.4" />
              <circle cx="100" cy="15" fill="var(--loader-pink)" fillOpacity="0.24" r="8" />
            </g>

            <g className={styles.ringInnerGroup}>
              <circle
                cx="100"
                cy="100"
                r="67"
                stroke={`url(#${sageGradId})`}
                strokeDasharray="95 36 55 235"
                strokeLinecap="round"
                strokeWidth="2.4"
              />
              <circle cx="167" cy="100" fill="var(--loader-sage)" r="3" />
            </g>
          </svg>

          <div className={styles.logoBadge}>
            <span aria-label="Biểu trưng cửa hàng" className={styles.monogram} role="img" />
          </div>
        </div>

        <div className={styles.statusLine}>
          <span aria-hidden="true" className={styles.statusDot} />
          <span className={styles.statusText}>{message}</span>
        </div>

        <div aria-hidden="true" className={styles.progressWrap}>
          <div className={styles.progressTrack}>
            <div className={styles.progressFill} />
          </div>
          <span className={styles.progressCaption}>{caption}</span>
        </div>
      </section>
    </Tag>
  )

  return portalTarget ? createPortal(loader, portalTarget) : loader
}
