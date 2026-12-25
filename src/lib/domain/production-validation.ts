import { z } from 'zod'
import { PRODUCT_UNITS, type ProductUnit } from '@/lib/domain/catalog-contract'

const decimalText = (label: string) => z.string()
  .trim()
  .regex(/^\d+(?:\.\d{1,3})?$/, `${label} phải là số không âm, tối đa 3 chữ số thập phân.`)
  .transform(Number)
  .refine(Number.isFinite, `${label} không hợp lệ.`)

const moneyText = (label: string) => z.string()
  .trim()
  .regex(/^\d+(?:\.\d{1,2})?$/, `${label} phải là số không âm, tối đa 2 chữ số thập phân.`)
  .transform(Number)
  .refine(Number.isFinite, `${label} không hợp lệ.`)

const jsonInputs = z.string().transform((raw, ctx) => {
  try {
    return JSON.parse(raw) as unknown
  } catch {
    ctx.addIssue({ code: 'custom', message: 'Danh sách nguyên liệu không đúng định dạng.' })
    return z.NEVER
  }
}).pipe(z.array(z.object({
  material_id: z.uuid('Chọn nguyên liệu hợp lệ.'),
  quantity_used: z.number().finite().positive('Lượng nguyên liệu phải lớn hơn 0.')
    .refine((value) => Math.round(value * 1000) / 1000 === value, 'Lượng nguyên liệu tối đa 3 chữ số thập phân.'),
})).min(1, 'Cần ít nhất 1 dòng nguyên liệu để làm sản phẩm.').max(100, 'Mỗi mẻ chỉ nhận tối đa 100 dòng nguyên liệu.'))

/** Validates values submitted by the production form. `estimatedUnitCost` comes from
 * current stock costs and is checked again by the database while posting the batch. */
export function createProductionBatchFormSchema(estimatedUnitCost?: number) {
  return z.object({
    production_mode: z.enum(['create', 'add'], { error: 'Loại thao tác không hợp lệ.' }),
    idempotency_key: z.uuid('Mã gửi không hợp lệ.'),
    output_product_id: z.string(),
    output_quantity: decimalText('Số lượng sản phẩm').refine((value) => value > 0, 'Số lượng sản phẩm phải lớn hơn 0.'),
    accessory_cost: moneyText('Giá ước tính phụ kiện'),
    inputs: jsonInputs,
    note: z.string().max(500, 'Ghi chú tối đa 500 ký tự.').optional(),
    new_product_name: z.string().trim().optional(),
    new_product_unit: z.string().optional(),
    new_product_price: z.preprocess(
      (value) => value === '' || value === undefined ? undefined : value,
      moneyText('Giá bán').optional(),
    ),
  }).superRefine((value, ctx) => {
    if (value.production_mode === 'add' && !z.uuid().safeParse(value.output_product_id).success) {
      ctx.addIssue({ code: 'custom', path: ['output_product_id'], message: 'Chọn sản phẩm cần làm thêm.' })
    }
    if (value.production_mode !== 'create') return
    if (!value.new_product_name) {
      ctx.addIssue({ code: 'custom', path: ['new_product_name'], message: 'Nhập tên sản phẩm.' })
    } else if (value.new_product_name.length > 160) {
      ctx.addIssue({ code: 'custom', path: ['new_product_name'], message: 'Tên sản phẩm tối đa 160 ký tự.' })
    }
    if (!PRODUCT_UNITS.includes(value.new_product_unit as ProductUnit)) {
      ctx.addIssue({ code: 'custom', path: ['new_product_unit'], message: 'Chọn đơn vị thành phẩm hợp lệ.' })
    }
    if (value.new_product_price === undefined) {
      ctx.addIssue({ code: 'custom', path: ['new_product_price'], message: 'Nhập giá bán mỗi đơn vị.' })
    } else if (estimatedUnitCost !== undefined && value.new_product_price <= estimatedUnitCost) {
      ctx.addIssue({ code: 'custom', path: ['new_product_price'], message: 'Giá bán mỗi đơn vị phải cao hơn giá vốn ước tính mỗi sản phẩm.' })
    }
  })
}

export type ProductionBatchFormData = z.output<ReturnType<typeof createProductionBatchFormSchema>>
