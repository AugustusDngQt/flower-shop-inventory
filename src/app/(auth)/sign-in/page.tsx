import { Suspense } from 'react'
import { AlertCircle, Mail, ShieldCheck } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageLoader } from '@/components/ui/page-loader'
import { signIn } from './actions'
import { PasswordInput, SignInSubmitButton } from './sign-in-controls'
import styles from './sign-in.module.css'

export default function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  return <Suspense fallback={<SignInLoading />}><SignInContent searchParams={searchParams} /></Suspense>
}

async function SignInContent({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams

  return (
    <main className={styles.stage}>
      <div className={styles.shell}>
        <div aria-hidden="true" className={styles.crownMedallion}>
          <span className={styles.jmMask} />
        </div>

        <section aria-labelledby="sign-in-title" className={styles.card}>
          <header className={styles.cardHeader}>
            <div className={styles.brandWordmark}>
              <strong>JangMi</strong>
              <span>Flower Boutique</span>
            </div>

            <div className={styles.dividerOrnament}>Không gian nội bộ</div>

            <h1 id="sign-in-title">Đăng nhập nhân viên</h1>
            <p className={styles.description}>
              Quản lý kho hoa tươi, công thức bó sản phẩm và đơn hàng tại tiệm.
            </p>
          </header>

          {error === 'invalid' ? (
            <div aria-live="polite" className={styles.error} role="alert">
              <AlertCircle aria-hidden="true" />
              <span>Email hoặc mật khẩu chưa đúng. Anh/chị thử lại nhé.</span>
            </div>
          ) : null}

          <form action={signIn} className={styles.form}>
            <div className={styles.field}>
              <Label htmlFor="email">Email tài khoản</Label>
              <div className={styles.inputBox}>
                <Mail aria-hidden="true" className={styles.inputIcon} />
                <Input
                  autoComplete="username"
                  id="email"
                  name="email"
                  placeholder="nhanvien@jangmi.vn"
                  required
                  type="email"
                />
              </div>
            </div>

            <div className={styles.field}>
              <Label htmlFor="password">Mật khẩu</Label>
              <PasswordInput />
            </div>

            <SignInSubmitButton />
          </form>
        </section>

        <div className={styles.notice}>
          <ShieldCheck aria-hidden="true" />
          <span>Tài khoản do chủ tiệm cấp · Dành riêng cho nhân viên JangMi</span>
        </div>
      </div>
    </main>
  )
}

function SignInLoading() {
  return <PageLoader as="main" message="Đang tải trang đăng nhập…" variant="fullscreen" />
}
