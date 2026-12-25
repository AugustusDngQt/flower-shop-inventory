'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Calendar, CirclePlus, Clock, ImageIcon, PackageOpen, ReceiptText, Wallet } from 'lucide-react'
import { DatePicker } from '@/components/ui/date-picker'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { shortReferenceId } from '@/lib/client/catalog-errors'
import type { ReceiptHistoryLine, ReceiptOptions, ReceiptRow, ReceiptsResult } from '@/lib/domain/catalog-contract'
import { formatCurrency, formatDateTime, formatQuantity } from '@/lib/domain/format'
import styles from '@/components/inventory/receipts-ledger.module.css'

export type DatePreset = 'today' | 'yesterday' | 'this-week' | 'last-week' | 'this-month' | 'all' | 'custom'
type FlagFilter = 'all' | 'waste' | 'photos'

const VN_OFFSET_MS = 7 * 60 * 60 * 1000

function getVnDateParts(date: Date) {
  const shifted = new Date(date.getTime() + VN_OFFSET_MS)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    dayOfWeek: shifted.getUTCDay(),
  }
}

function vnDayStartMs(year: number, month: number, day: number) {
  return Date.UTC(year, month, day, 0, 0, 0, 0) - VN_OFFSET_MS
}

function formatLocalYmd(ms: number) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(ms))
}

export function getPresetRangeStrings(
  preset: DatePreset,
  nowMs: number,
  customFrom: Date | undefined,
  customTo: Date | undefined,
): { from: string; to: string; startMs: number | null; endMs: number | null } {
  const { year, month, day, dayOfWeek } = getVnDateParts(new Date(nowMs))
  const todayStart = vnDayStartMs(year, month, day)
  const dayMs = 86_400_000
  const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1
  const thisWeekStart = todayStart - mondayOffset * dayMs

  switch (preset) {
    case 'today':
      return { from: formatLocalYmd(todayStart), to: formatLocalYmd(todayStart), startMs: todayStart, endMs: todayStart + dayMs - 1 }
    case 'yesterday':
      return {
        from: formatLocalYmd(todayStart - dayMs),
        to: formatLocalYmd(todayStart - dayMs),
        startMs: todayStart - dayMs,
        endMs: todayStart - 1,
      }
    case 'this-week':
      return {
        from: formatLocalYmd(thisWeekStart),
        to: formatLocalYmd(thisWeekStart + 6 * dayMs),
        startMs: thisWeekStart,
        endMs: thisWeekStart + 7 * dayMs - 1,
      }
    case 'last-week':
      return {
        from: formatLocalYmd(thisWeekStart - 7 * dayMs),
        to: formatLocalYmd(thisWeekStart - dayMs),
        startMs: thisWeekStart - 7 * dayMs,
        endMs: thisWeekStart - 1,
      }
    case 'this-month': {
      const monthStart = vnDayStartMs(year, month, 1)
      const nextMonthStart = vnDayStartMs(year, month + 1, 1)
      return {
        from: formatLocalYmd(monthStart),
        to: formatLocalYmd(nextMonthStart - dayMs),
        startMs: monthStart,
        endMs: nextMonthStart - 1,
      }
    }
    case 'custom': {
      const startMs = customFrom
        ? vnDayStartMs(customFrom.getFullYear(), customFrom.getMonth(), customFrom.getDate())
        : vnDayStartMs(year, month, 1)
      const endMs = customTo
        ? vnDayStartMs(customTo.getFullYear(), customTo.getMonth(), customTo.getDate()) + dayMs - 1
        : todayStart + dayMs - 1
      return {
        from: formatLocalYmd(startMs),
        to: formatLocalYmd(endMs),
        startMs,
        endMs,
      }
    }
    case 'all':
    default:
      return {
        from: '2020-01-01',
        to: formatLocalYmd(todayStart + 365 * dayMs),
        startMs: null,
        endMs: null,
      }
  }
}

function getGroupLabel(isoDate: string, nowMs: number) {
  const { year: nowY, month: nowM, day: nowD, dayOfWeek: nowDow } = getVnDateParts(new Date(nowMs))
  const todayStart = vnDayStartMs(nowY, nowM, nowD)
  const dayMs = 86_400_000
  const mondayOffset = nowDow === 0 ? 6 : nowDow - 1
  const thisWeekStart = todayStart - mondayOffset * dayMs
  const thisMonthStart = vnDayStartMs(nowY, nowM, 1)

  const targetMs = Date.parse(isoDate)
  const { year: y, month: m } = getVnDateParts(new Date(targetMs))
  const monthLabel = `Tháng ${String(m + 1).padStart(2, '0')}/${y}`

  if (targetMs >= thisWeekStart) return `Tuần này · ${monthLabel}`
  if (targetMs >= thisMonthStart) return `Đầu ${monthLabel.toLowerCase()}`
  return monthLabel
}

function lineSubtotal(line: ReceiptHistoryLine): number {
  if (
    line.purchase_quantity !== null &&
    line.unit_price_purchase !== null &&
    line.purchase_quantity > 0 &&
    line.unit_price_purchase >= 0
  ) {
    return line.purchase_quantity * line.unit_price_purchase
  }
  if (line.received_quantity_base !== null && line.unit_cost_base !== null) {
    return line.received_quantity_base * line.unit_cost_base
  }
  return 0
}

function receiptSpend(receipt: ReceiptRow): number {
  return receipt.lines.reduce((sum, line) => sum + lineSubtotal(line), 0)
}

function receiptWaste(receipt: ReceiptRow): number {
  return receipt.lines.reduce((sum, line) => sum + (line.waste_quantity_base ?? 0), 0)
}

function formatReceiptRef(receipt: ReceiptRow): string {
  return `PN-${shortReferenceId(receipt.id)}`
}

export function ReceiptsLedgerView({
  result,
  initialNowIso,
  initialDatePreset,
  selectedId,
  onSelectReceipt,
  onCreateReceipt,
  onFetchReceipts,
  loadingMore = false,
  materialFilterId,
}: {
  result: ReceiptsResult
  initialNowIso: string
  initialDatePreset?: DatePreset
  selectedId?: string | null
  onSelectReceipt?: (receiptId: string) => void
  onCreateReceipt: () => void
  onFetchReceipts?: (options: ReceiptOptions, append: boolean) => Promise<void> | void
  loadingMore?: boolean
  materialFilterId?: string
}) {
  const nowMs = useMemo(() => Date.parse(initialNowIso), [initialNowIso])
  const initialVnParts = useMemo(() => getVnDateParts(new Date(nowMs)), [nowMs])

  const [datePreset, setDatePreset] = useState<DatePreset>(
    () => initialDatePreset ?? (result.rows.length ? 'this-month' : 'all'),
  )
  const [customFrom, setCustomFrom] = useState<Date | undefined>(
    () => new Date(initialVnParts.year, initialVnParts.month, 1),
  )
  const [customTo, setCustomTo] = useState<Date | undefined>(
    () => new Date(initialVnParts.year, initialVnParts.month, initialVnParts.day),
  )
  const [flagFilter, setFlagFilter] = useState<FlagFilter>('all')
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(result.rows[0]?.id ?? null)
  const [lightbox, setLightbox] = useState<{ src: string; label: string } | null>(null)

  const currentSelectedId = selectedId ?? internalSelectedId

  useEffect(() => {
    if (!lightbox) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightbox])

  function applyRemoteQuery(nextPreset: DatePreset, nextFlag: FlagFilter, nextFrom?: Date, nextTo?: Date) {
    if (!onFetchReceipts) return
    const range = getPresetRangeStrings(nextPreset, nowMs, nextFrom ?? customFrom, nextTo ?? customTo)
    void onFetchReceipts(
      {
        from: range.from,
        to: range.to,
        material_id: materialFilterId,
        hasWaste: nextFlag === 'waste' ? true : undefined,
        hasPhotos: nextFlag === 'photos' ? true : undefined,
      },
      false,
    )
  }

  // When onFetchReceipts is NOT supplied (e.g., static snapshot), filter client-side gracefully.
  const visibleReceipts = useMemo(() => {
    if (onFetchReceipts) return result.rows
    const range = getPresetRangeStrings(datePreset, nowMs, customFrom, customTo)
    return result.rows.filter((r) => {
      const t = Date.parse(r.received_at)
      if (range.startMs !== null && t < range.startMs) return false
      if (range.endMs !== null && t > range.endMs) return false
      if (flagFilter === 'waste' && receiptWaste(r) <= 0) return false
      if (flagFilter === 'photos' && r.imageUrls.length === 0) return false
      return true
    })
  }, [customFrom, customTo, datePreset, flagFilter, nowMs, onFetchReceipts, result.rows])

  const activeReceipt = useMemo(() => {
    if (!visibleReceipts.length) return null
    return visibleReceipts.find((r) => r.id === currentSelectedId) ?? visibleReceipts[0]
  }, [currentSelectedId, visibleReceipts])

  const groupedReceipts = useMemo(() => {
    const groups: { label: string; items: ReceiptRow[] }[] = []
    for (const r of visibleReceipts) {
      const label = getGroupLabel(r.received_at, nowMs)
      const current = groups[groups.length - 1]
      if (current && current.label === label) {
        current.items.push(r)
      } else {
        groups.push({ label, items: [r] })
      }
    }
    return groups
  }, [nowMs, visibleReceipts])

  const { totals } = result

  if (!result.rows.length && totals.receiptCount === 0 && flagFilter === 'all') {
    return (
      <section aria-label="Chưa có phiếu nhập hàng" className={styles.emptyState}>
        <div className={styles.emptyIcon}>
          <PackageOpen aria-hidden="true" size={24} />
        </div>
        <h2>Chưa có phiếu nhập hàng nào</h2>
        <p>
          Lập phiếu nhập hàng đầu tiên cho nguyên liệu hoặc phụ liệu để cập nhật tồn kho và giá vốn bình quân.
        </p>
        <Button onClick={onCreateReceipt} type="button">
          <CirclePlus aria-hidden="true" size={16} /> Tạo phiếu nhập đầu tiên
        </Button>
      </section>
    )
  }

  const activeTotal = activeReceipt ? receiptSpend(activeReceipt) : 0
  const activeWasteLines = activeReceipt
    ? activeReceipt.lines.filter((line) => (line.waste_quantity_base ?? 0) > 0)
    : []

  return (
    <div className={styles.ledgerRoot}>
      <section aria-label="Tổng hợp kỳ nhập hàng" className={styles.kpiStrip}>
        <div className={styles.kpiCard}>
          <span className={`${styles.kpiIcon} ${styles.kpiRose}`}>
            <Wallet aria-hidden="true" size={18} />
          </span>
          <div className={styles.kpiMeta}>
            <span className={styles.kpiLabel}>Tổng chi trong kỳ đã chọn</span>
            <strong className={styles.kpiVal}>{formatCurrency(totals.totalSpend)}</strong>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <span className={`${styles.kpiIcon} ${styles.kpiSage}`}>
            <ReceiptText aria-hidden="true" size={18} />
          </span>
          <div className={styles.kpiMeta}>
            <span className={styles.kpiLabel}>Số phiếu trong kỳ</span>
            <strong className={styles.kpiVal}>{totals.receiptCount} phiếu</strong>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <span className={`${styles.kpiIcon} ${styles.kpiButter}`}>
            <PackageOpen aria-hidden="true" size={18} />
          </span>
          <div className={styles.kpiMeta}>
            <span className={styles.kpiLabel}>Tổng nhận theo đơn vị (toàn kỳ)</span>
            <div className="flex flex-wrap gap-1 mt-0.5">
              {totals.byUnit.length ? (
                totals.byUnit.map((entry) => (
                  <span className="wb-kind-badge wb-kind-material mono-num" key={entry.unit}>
                    {formatQuantity(entry.receivedQuantity)} {entry.unit}
                    {entry.wasteQuantity > 0 ? ` (−${formatQuantity(entry.wasteQuantity)} hỏng)` : ''}
                  </span>
                ))
              ) : (
                <strong className={styles.kpiVal}>0</strong>
              )}
            </div>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <span className={`${styles.kpiIcon} ${styles.kpiDanger}`}>
            <AlertTriangle aria-hidden="true" size={18} />
          </span>
          <div className={styles.kpiMeta}>
            <span className={styles.kpiLabel}>Phiếu có hao hụt · Ảnh (toàn kỳ)</span>
            <strong className={styles.kpiVal}>
              {totals.wasteReceiptCount} hỏng · {totals.photoReceiptCount} ảnh
            </strong>
          </div>
        </div>
      </section>

      <section aria-label="Bộ lọc danh sách phiếu nhập" className={styles.toolbar}>
        <div aria-label="Lọc theo trạng thái phiếu" className={styles.filterTabs} role="tablist">
          <button
            aria-selected={flagFilter === 'all'}
            className={`${styles.filterTab} ${flagFilter === 'all' ? styles.filterTabActive : ''}`}
            onClick={() => {
              setFlagFilter('all')
              applyRemoteQuery(datePreset, 'all')
            }}
            role="tab"
            type="button"
          >
            Tất cả <span className={styles.filterCount}>{totals.receiptCount}</span>
          </button>
          <button
            aria-selected={flagFilter === 'waste'}
            className={`${styles.filterTab} ${flagFilter === 'waste' ? styles.filterTabActive : ''}`}
            onClick={() => {
              setFlagFilter('waste')
              applyRemoteQuery(datePreset, 'waste')
            }}
            role="tab"
            type="button"
          >
            Có hao hụt <span className={styles.filterCount}>{totals.wasteReceiptCount}</span>
          </button>
          <button
            aria-selected={flagFilter === 'photos'}
            className={`${styles.filterTab} ${flagFilter === 'photos' ? styles.filterTabActive : ''}`}
            onClick={() => {
              setFlagFilter('photos')
              applyRemoteQuery(datePreset, 'photos')
            }}
            role="tab"
            type="button"
          >
            Có ảnh chứng từ <span className={styles.filterCount}>{totals.photoReceiptCount}</span>
          </button>
        </div>

        <div className={styles.toolbarControls}>
          <div className={styles.dateSelectWrap}>
            <Calendar aria-hidden="true" className={styles.calIcon} size={15} />
            <Select
              onValueChange={(value) => {
                const next = value as DatePreset
                setDatePreset(next)
                applyRemoteQuery(next, flagFilter)
              }}
              value={datePreset}
            >
              <SelectTrigger aria-label="Lọc theo mốc thời gian" className={styles.dateSelect}>
                <SelectValue placeholder="Chọn mốc thời gian" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="today">Hôm nay</SelectItem>
                <SelectItem value="yesterday">Hôm qua</SelectItem>
                <SelectItem value="this-week">Tuần này</SelectItem>
                <SelectItem value="last-week">Tuần trước</SelectItem>
                <SelectItem value="this-month">Tháng này</SelectItem>
                <SelectItem value="all">Tất cả thời gian</SelectItem>
                <SelectItem value="custom">Tùy chọn...</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {datePreset === 'custom' ? (
            <div aria-label="Chọn khoảng thời gian tùy chỉnh" className={styles.customRangeBox}>
              <div className={styles.dtField}>
                <span>Từ</span>
                <DatePicker
                  ariaLabel="Từ ngày"
                  className={styles.datePickerTrigger}
                  onSelect={(nextDate) => {
                    setCustomFrom(nextDate)
                    applyRemoteQuery('custom', flagFilter, nextDate, customTo)
                  }}
                  placeholder="Từ ngày"
                  selected={customFrom}
                />
              </div>
              <div className={styles.dtField}>
                <span>Đến</span>
                <DatePicker
                  ariaLabel="Đến ngày"
                  className={styles.datePickerTrigger}
                  onSelect={(nextDate) => {
                    setCustomTo(nextDate)
                    applyRemoteQuery('custom', flagFilter, customFrom, nextDate)
                  }}
                  placeholder="Đến ngày"
                  selected={customTo}
                />
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section className={styles.workspace}>
        <div className="grid gap-3">
          <div aria-label="Danh sách phiếu nhập hàng" className={styles.ledgerPane} role="listbox">
            {groupedReceipts.length ? (
              groupedReceipts.map((group) => (
                <div key={group.label}>
                  <div className={styles.groupHeader}>
                    <span>{group.label}</span>
                    <span>{group.items.length} phiếu</span>
                  </div>
                  {group.items.map((receipt, index) => {
                    const isSelected = activeReceipt?.id === receipt.id
                    const total = receiptSpend(receipt)
                    const waste = receiptWaste(receipt)
                    const receiptRef = formatReceiptRef(receipt)
                    const toneClass = [ '', styles.toneSage, styles.toneButter ][index % 3]

                    return (
                      <button
                        aria-selected={isSelected}
                        className={`${styles.ledgerRow} ${isSelected ? styles.ledgerRowSelected : ''}`}
                        key={receipt.id}
                        onClick={() => {
                          setInternalSelectedId(receipt.id)
                          onSelectReceipt?.(receipt.id)
                        }}
                        role="option"
                        type="button"
                      >
                        <div className={styles.rowTop}>
                          <div className={styles.rowSupplierWrap}>
                            <span className={`${styles.supplierBadge} ${toneClass} mono-num`}>PN</span>
                            <div className={styles.rowTitleBlock}>
                              <span className={`${styles.rowSupplier} mono-num`}>{receiptRef}</span>
                              <span className={styles.rowCreator}>Người lập: {receipt.creatorName}</span>
                            </div>
                          </div>
                          <div className={styles.rowTotalWrap}>
                            <span className={styles.rowTotal}>{formatCurrency(total)}</span>
                            <span className={styles.rowCount}>{receipt.lines.length} dòng</span>
                          </div>
                        </div>
                        <div className={styles.rowBottom}>
                          <span className={styles.rowDatetime}>
                            <Clock aria-hidden="true" size={12} />
                            {formatDateTime(receipt.received_at)}
                          </span>
                          <div className={styles.rowFlags}>
                            {waste > 0 ? (
                              <span className={`${styles.flagPill} ${styles.flagWaste}`}>
                                Hỏng {formatQuantity(waste)}
                              </span>
                            ) : null}
                            {receipt.imageUrls.length > 0 ? (
                              <span className={`${styles.flagPill} ${styles.flagPhoto}`}>
                                <ImageIcon aria-hidden="true" size={11} /> {receipt.imageUrls.length} ảnh
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              ))
            ) : (
              <div className={styles.emptyFiltered}>
                <span>Không có phiếu nhập nào khớp bộ lọc hoặc khoảng thời gian đã chọn.</span>
                <button
                  className={styles.resetBtn}
                  onClick={() => {
                    setFlagFilter('all')
                    setDatePreset('all')
                    applyRemoteQuery('all', 'all')
                  }}
                  type="button"
                >
                  Xem tất cả phiếu nhập
                </button>
              </div>
            )}
          </div>

          {result.nextCursor && onFetchReceipts ? (
            <div className="flex justify-center">
              <Button
                disabled={loadingMore}
                onClick={() => {
                  const range = getPresetRangeStrings(datePreset, nowMs, customFrom, customTo)
                  void onFetchReceipts(
                    {
                      from: range.from,
                      to: range.to,
                      cursor: result.nextCursor ?? undefined,
                      material_id: materialFilterId,
                      hasWaste: flagFilter === 'waste' ? true : undefined,
                      hasPhotos: flagFilter === 'photos' ? true : undefined,
                    },
                    true,
                  )
                }}
                type="button"
                variant="outline"
              >
                {loadingMore ? 'Đang tải thêm…' : 'Tải thêm phiếu nhập'}
              </Button>
            </div>
          ) : null}
        </div>

        <aside aria-live="polite" className={styles.inspectorPane}>
          {activeReceipt ? (
            <>
              <div className={styles.inspectorHead}>
                <div className={styles.inspectorTitleGroup}>
                  <span className={styles.statusBadge}>Đã ghi nhận</span>
                  <h2 className="mono-num">{formatReceiptRef(activeReceipt)}</h2>
                  <div className={styles.inspectorSub}>
                    <span>Ngày nhập {formatDateTime(activeReceipt.received_at)}</span>
                    <span>·</span>
                    <span>
                      Người lập: <strong>{activeReceipt.creatorName}</strong>
                    </span>
                  </div>
                </div>
                <div className={styles.inspectorTotalBox}>
                  <span>Tổng giá trị phiếu</span>
                  <strong>{formatCurrency(activeTotal)}</strong>
                </div>
              </div>

              <div className={styles.inspectorBody}>
                {activeWasteLines.length > 0 ? (
                  <div className={styles.wasteAlert} role="note">
                    <AlertTriangle aria-hidden="true" size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                    <div>
                      <strong>Ghi nhận hao hụt khi nhận hàng</strong>
                      {activeWasteLines
                        .map(
                          (line) =>
                            `${line.item_name_snapshot ?? 'Hàng hóa'}: ${formatQuantity(line.waste_quantity_base)} ${
                              line.item_unit_snapshot ?? ''
                            }${line.waste_reason ? ` (${line.waste_reason})` : ''}`,
                        )
                        .join(' · ')}
                    </div>
                  </div>
                ) : null}

                <div>
                  <p className={styles.sectionTitle}>
                    <span>Chi tiết mặt hàng ({activeReceipt.lines.length} dòng)</span>
                    <span>Giá vốn theo đơn vị kho</span>
                  </p>
                  <div className={styles.linesTableWrap}>
                    <table className={styles.linesTable}>
                      <thead>
                        <tr>
                          <th>Hàng hóa &amp; Quy đổi</th>
                          <th className={styles.numCol}>Thực nhận</th>
                          <th className={styles.numCol}>Giá vốn/đv</th>
                          <th className={styles.numCol}>Thành tiền</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeReceipt.lines.map((line) => {
                          const total = lineSubtotal(line)
                          const unitLabel = line.item_unit_snapshot ?? ''
                          const hasConversion =
                            line.conversion_factor !== null &&
                            line.conversion_factor !== 1 &&
                            Boolean(line.purchase_unit)

                          return (
                            <tr key={line.line_id}>
                              <td>
                                <span className={styles.lineName}>{line.item_name_snapshot ?? 'Hàng hóa đã ẩn'}</span>
                                <span className={`${styles.lineConv} mono-num`}>
                                  {hasConversion && line.purchase_quantity !== null && line.conversion_factor !== null
                                    ? `Mua ${formatQuantity(line.purchase_quantity)} ${line.purchase_unit} × ${formatQuantity(
                                        line.conversion_factor,
                                      )} = ${formatQuantity(line.received_quantity_base)} ${unitLabel}`
                                    : `${formatQuantity(line.received_quantity_base)} ${unitLabel}`}
                                </span>
                                {(line.waste_quantity_base ?? 0) > 0 ? (
                                  <div className={styles.lineWasteTag}>
                                    Hỏng {formatQuantity(line.waste_quantity_base)} {unitLabel}
                                    {line.waste_reason ? `: ${line.waste_reason}` : ''}
                                  </div>
                                ) : null}
                              </td>
                              <td className={`${styles.numCol} mono-num`}>
                                {formatQuantity(line.received_quantity_base)} {unitLabel}
                              </td>
                              <td className={`${styles.numCol} mono-num`}>
                                {line.unit_cost_base !== null ? formatCurrency(line.unit_cost_base) : '—'}
                                <span className={styles.lineUnitHint}>/{unitLabel}</span>
                              </td>
                              <td className={`${styles.numCol} mono-num`}>
                                <strong>{formatCurrency(total)}</strong>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {activeReceipt.note ? (
                  <div>
                    <p className={styles.sectionTitle}>Ghi chú phiếu nhập</p>
                    <div className={styles.noteBox}>{activeReceipt.note}</div>
                  </div>
                ) : null}

                {activeReceipt.imageUrls.length > 0 ? (
                  <div>
                    <p className={styles.sectionTitle}>
                      <span>Ảnh chứng từ ({activeReceipt.imageUrls.length})</span>
                      <span style={{ fontWeight: 500, textTransform: 'none', letterSpacing: 0 }}>
                        Bấm ảnh để phóng to
                      </span>
                    </p>
                    <div className={styles.photoGrid}>
                      {activeReceipt.imageUrls.map((url, idx) => (
                        <button
                          aria-label={`Xem ảnh chứng từ ${idx + 1}`}
                          className={styles.photoCard}
                          key={url}
                          onClick={() =>
                            setLightbox({
                              src: url,
                              label: `${formatReceiptRef(activeReceipt)} · ${formatDateTime(
                                activeReceipt.received_at,
                              )} — Ảnh ${idx + 1}/${activeReceipt.imageUrls.length}`,
                            })
                          }
                          type="button"
                        >
                          <img alt={`${formatReceiptRef(activeReceipt)} - ảnh ${idx + 1}`} src={url} />
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <div className={styles.emptyFiltered}>
              <span>Chọn một phiếu nhập ở danh sách để xem chi tiết.</span>
            </div>
          )}
        </aside>
      </section>

      <Sheet onOpenChange={(open) => { if (!open) setLightbox(null) }} open={Boolean(lightbox)}>
        <SheetContent className="page-sheet lightbox-sheet" showCloseButton side="right">
          <SheetHeader className="page-sheet-header">
            <p className="eyebrow">CHỨNG TỪ PHIẾU NHẬP</p>
            <SheetTitle>Xem ảnh chứng từ</SheetTitle>
            <SheetDescription>{lightbox?.label ?? ''}</SheetDescription>
          </SheetHeader>
          {lightbox ? (
            <div className="page-sheet-body">
              <img alt={lightbox.label} className="page-sheet-lightbox-img" src={lightbox.src} />
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  )
}
