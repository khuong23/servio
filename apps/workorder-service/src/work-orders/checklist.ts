import { ConflictException, BadRequestException } from '@nestjs/common';
import {
  validChecklist,
  type ChecklistItem,
  type ChecklistResult,
} from '@pbl6/event-contracts';
export function validateResults(
  items: ChecklistItem[],
  results: ChecklistResult[],
  complete = false,
  maintenance = false,
) {
  const ids = new Set<string>();
  for (const result of results) {
    const item = items.find((i) => i.id === result.itemId);
    if (
      !item ||
      ids.has(result.itemId) ||
      (!maintenance && ['PASSED', 'FAILED'].includes(result.status)) ||
      !['NOT_DONE', 'DONE', 'PASSED', 'FAILED', 'NOT_APPLICABLE'].includes(result.status) ||
      typeof result.note !== 'string' ||
      result.note.length > 2000
    )
      throw new BadRequestException({
        code: 'INVALID_CHECKLIST_RESULT',
        message: 'Unknown, duplicate or invalid checklist item',
      });
    const fix = result.correction;
    if (fix && (!maintenance || result.status !== 'PASSED' ||
      !fix.before?.trim() || !fix.after?.trim() ||
      (fix.method === 'REPLACE' ? !fix.usageId : fix.method !== 'ADJUST' || fix.usageId !== undefined)))
      throw new BadRequestException('Cần ghi nhận trước và sau khắc phục, kèm lần cấp nếu thay phụ tùng.');
    if (complete && maintenance && result.status === 'FAILED')
      throw new ConflictException({code:'CHECKLIST_INCOMPLETE', message:'Khắc phục và kiểm tra lại các mục không đạt trước khi nghiệm thu.'});
    ids.add(result.itemId);
    if ((result.status === 'FAILED' ||
        (item.action === 'MEASURE' && result.status === 'PASSED')) &&
        !result.note.trim())
      throw new BadRequestException({
        code: 'CHECKLIST_REASON_REQUIRED',
        message: 'Cần ghi kết quả đo hoặc lý do không đạt.',
      });
    if (
      result.status === 'NOT_APPLICABLE' &&
      (!item.allowNotApplicable || !result.note.trim())
    )
      throw new BadRequestException({
        code: 'CHECKLIST_REASON_REQUIRED',
        message: 'This item requires completion or an allowed N/A with reason',
      });
  }
  if (
    complete &&
    items.some(
      (item) =>
        item.required &&
        !results.some(
          (r) =>
            r.itemId === item.id &&
            ['DONE', 'PASSED', 'FAILED', 'NOT_APPLICABLE'].includes(r.status),
        ),
    )
  )
    throw new ConflictException({
      code: 'CHECKLIST_INCOMPLETE',
      message:
        'Complete all required checklist items before submitting the report',
    });
}
export function preserveFailures(previous: ChecklistResult[], results: ChecklistResult[]) {
  for (const next of results) {
    if (next.correction && !previous.some(prior =>
      prior.itemId === next.itemId && (prior.status === 'FAILED' || prior.correction)))
      throw new BadRequestException('Lưu kết quả không đạt trước khi khắc phục.');
  }
  for (const prior of previous) {
    if (prior.status !== 'FAILED' && !prior.correction) continue;
    const next = results.find(r => r.itemId === prior.itemId);
    if (!next || (next.status !== 'FAILED' && !next.correction))
      throw new BadRequestException('Hạng mục không đạt cần ghi nhận khắc phục và kiểm tra lại.');
  }
}
export function requiredChecklist(raw: unknown): ChecklistItem[] {
  if (!validChecklist(raw))
    throw new ConflictException({
      code: 'CHECKLIST_INVALID',
      message: 'Stored work instructions need reconciliation',
    });
  return raw;
}
