'use client'

import { useState } from 'react'
import { ChevronsUpDown, LogOut, Settings, UserRound } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import styles from '@/app/(dashboard)/dashboard-shell.module.css'

type AccountMenuProps = {
  displayName: string
  initials: string
  email?: string
  roleLabel: string
  signOutAction: () => Promise<void>
}

export function AccountMenu({
  displayName,
  initials,
  email,
  roleLabel,
  signOutAction,
}: AccountMenuProps) {
  const [open, setOpen] = useState(false)
  const [pendingPageNotice, setPendingPageNotice] = useState<string | null>(null)

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen)
    if (!nextOpen) setPendingPageNotice(null)
  }

  return (
    <div className={styles.accountMenuWrap} data-account-wrap="">
      <Popover onOpenChange={handleOpenChange} open={open}>
        <PopoverTrigger asChild>
          <button
            aria-label={`Tài khoản ${displayName}, ${roleLabel}`}
            className={styles.accountTrigger}
            data-account-trigger=""
            type="button"
          >
            <Avatar className={styles.accountAvatar} size="sm">
              <AvatarFallback className={styles.accountAvatarFallback}>{initials}</AvatarFallback>
            </Avatar>
            <span className={styles.accountCopy} data-account-copy="">
              <strong>{displayName}</strong>
              <small>{roleLabel}</small>
            </span>
            <ChevronsUpDown aria-hidden="true" className={styles.accountChevron} data-account-chevron="" size={14} />
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          aria-label="Tùy chọn tài khoản"
          className={styles.accountTooltip}
          side="top"
          sideOffset={8}
        >
          <div className={styles.accountTooltipHeader}>
            <Avatar className={styles.accountAvatar} size="sm">
              <AvatarFallback className={styles.accountAvatarFallback}>{initials}</AvatarFallback>
            </Avatar>
            <div className={styles.accountTooltipIdentity}>
              <strong>{displayName}</strong>
              <small>{email || roleLabel}</small>
            </div>
          </div>

          <div className={styles.accountTooltipDivider} aria-hidden="true" />

          <div className={styles.accountTooltipActions}>
            <button
              className={styles.accountMenuButton}
              onClick={() => setPendingPageNotice('Trang cá nhân chưa có sẵn (đang hoàn thiện UI).')}
              type="button"
            >
              <UserRound aria-hidden="true" size={15} />
              <span>Trang cá nhân</span>
              <span className={styles.accountMenuHint}>Sắp có</span>
            </button>

            <button
              className={styles.accountMenuButton}
              onClick={() => setPendingPageNotice('Trang cài đặt chưa có sẵn (đang hoàn thiện UI).')}
              type="button"
            >
              <Settings aria-hidden="true" size={15} />
              <span>Cài đặt</span>
              <span className={styles.accountMenuHint}>Sắp có</span>
            </button>
          </div>

          {pendingPageNotice ? (
            <p className={styles.accountPendingNotice} role="status">
              {pendingPageNotice}
            </p>
          ) : null}

          <div className={styles.accountTooltipDivider} aria-hidden="true" />

          <form action={signOutAction} className={styles.accountSignOutForm}>
            <button className={`${styles.accountMenuButton} ${styles.accountSignOutButton}`} type="submit">
              <LogOut aria-hidden="true" size={15} />
              <span>Đăng xuất</span>
            </button>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  )
}
