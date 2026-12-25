'use client'

import { useState } from 'react'
import { useFormStatus } from 'react-dom'
import { ArrowRight, Eye, EyeOff, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import styles from './sign-in.module.css'

/** Password field with a leading lock icon and visibility toggle. */
export function PasswordInput() {
  const [visible, setVisible] = useState(false)

  return (
    <div className={styles.inputBox}>
      <Lock aria-hidden="true" className={styles.inputIcon} />
      <Input
        autoComplete="current-password"
        id="password"
        name="password"
        placeholder="Nhập mật khẩu"
        required
        type={visible ? 'text' : 'password'}
      />
      <button
        aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        aria-pressed={visible}
        className={styles.pwToggle}
        onClick={() => setVisible((prev) => !prev)}
        type="button"
      >
        {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </button>
    </div>
  )
}

/** Form submit button that reflects server action pending state via useFormStatus. */
export function SignInSubmitButton() {
  const { pending } = useFormStatus()

  return (
    <Button className={styles.submit} disabled={pending} size="lg" type="submit">
      {pending ? (
        <>
          <span aria-hidden="true" className={styles.spinner} />
          <span>Đang mở không gian quản lý…</span>
        </>
      ) : (
        <>
          <span>Đăng nhập</span>
          <ArrowRight aria-hidden="true" />
        </>
      )}
    </Button>
  )
}
