import { WorkOrderWorkflowService } from './workflow.service';
import { preserveFailures, validateResults } from './checklist';
const items = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Inspect',
    action: 'INSPECT' as const,
    instructions: '',
    required: true,
    allowNotApplicable: false,
  },
];
describe('work order required checklist', () => {
  it('blocks an omitted or not-done required result at completion', () => {
    expect(() => validateResults(items, [], true)).toThrow(
      'Complete all required',
    );
    expect(() =>
      validateResults(
        items,
        [{ itemId: items[0].id, status: 'NOT_DONE', note: '' }],
        true,
      ),
    ).toThrow();
  });
  it('rejects forged IDs, duplicate results and forbidden N/A', () => {
    const result = {
      itemId: items[0].id,
      status: 'DONE' as const,
      note: 'Checked',
    };
    expect(() => validateResults(items, [result, result])).toThrow();
    expect(() =>
      validateResults(items, [{ ...result, itemId: 'other' }]),
    ).toThrow();
    expect(() =>
      validateResults(items, [
        { ...result, status: 'NOT_APPLICABLE', note: 'Reason' },
      ]),
    ).toThrow();
  });
  it('accepts DONE or explicitly allowed N/A with reason', () => {
    expect(() =>
      validateResults(
        items,
        [{ itemId: items[0].id, status: 'DONE', note: '' }],
        true,
      ),
    ).not.toThrow();
    expect(() =>
      validateResults(
        [{ ...items[0], allowNotApplicable: true }],
        [
          {
            itemId: items[0].id,
            status: 'NOT_APPLICABLE',
            note: 'Optional module not installed',
          },
        ],
        true,
      ),
    ).not.toThrow();
  });
});

it('requires a recheck after failed maintenance and a handover for replacement', () => {
  const failed = {itemId:items[0].id, status:'FAILED' as const, note:'Nhiệt độ bất thường'};
  const passed = {...failed,status:'PASSED' as const};
  expect(() => validateResults(items,[failed],false,true)).not.toThrow();
  expect(() => validateResults(items,[failed],true,true)).toThrow();
  expect(() => preserveFailures([failed],[passed])).toThrow();
  expect(() => preserveFailures([failed],[])).toThrow();
  const correction = {method:'ADJUST' as const,before:'30°C',after:'25°C'};
  expect(() => validateResults(items,[{...passed, correction}],true,true)).not.toThrow();
  expect(() => validateResults(items,[{...passed, correction:{...correction,method:'REPLACE'}}],true,true)).toThrow();
});

it('rejects invented or duplicated maintenance handovers and uses the inventory snapshot', async () => {
  const service = new WorkOrderWorkflowService({} as never, undefined, {
    maintenanceParts: async () => [{
      id:'line', workOrderId:'order', quantityOutstanding:'1',
      partSnapshot:{name:'Lọc bụi',sku:'L1',unit:'bộ'},
    }],
  } as never);
  const entry = {itemId:items[0].id,status:'PASSED' as const,note:'private',
    correction:{method:'REPLACE' as const,before:'Rách',after:'Đạt',usageId:'line'}};
  const verify = (order:string,rows:typeof entry[]) => service['verifiedParts']({} as never,order,rows);
  expect((await verify('order',[entry])).get('line')).toBe('Lọc bụi · L1 × 1 bộ');
  await expect(verify('other',[entry])).rejects.toThrow();
  await expect(verify('order',[entry,entry])).rejects.toThrow();
});
