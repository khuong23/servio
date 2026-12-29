import { useSupportRequest } from "../../routes/use-support-request";
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight, Bell, Boxes, ChevronRight, ClipboardCheck,
  ClipboardList, FileText, Inbox, PackageCheck, Plus, QrCode,
  RefreshCw, type LucideIcon,
} from 'lucide-react';
import { StatusBadge } from '../../components/Badges';
import { PageTitle } from '../../components/PageTitle';
import { useDirectory } from '../../routes/registration-data';
import { states } from '../../routes/issue-states';
import { reports, type Issue } from '../../routes/SiteIssues';
import { requestStatuses, requestStatusLabels, useWorkspaceData } from './workspace-data';
import type { EquipmentRecord, Page } from '../../types/domain';
import './customer-dashboard.css';

type Queue = {
  label: string;
  hint: string;
  icon: LucideIcon;
  path: string;
  kind: 'issue' | 'request' | 'receipt' | 'plan' | 'task' | 'qr';
};
type Entry = Issue | { id: string; requestNo: string; equipmentId: string; status: string; type: string; title: string; createdAt: string }
  | { id: string; reportCount: number; equipment: {assetCode: string; displayName?: string}; issueType?: string; description: string; createdAt: string }
  | EquipmentRecord
  | { id: string; equipmentId: string; nextDueDate: string; name: string }
  | { id: string; equipmentId: string; scheduledDate: string; instructionTitle?: string; status: string;
      completionSummary?: { checklist?: { title: string; status: string }[] } };

const requestTypes: Record<string, string> = {
  REPAIR: 'Báo sự cố / Sửa chữa',
  WARRANTY: 'Bảo hành', INSPECTION: 'Khảo sát',
};
const pending: Queue = {
  label: 'Báo lỗi cần xử lý', hint: 'Gồm báo lỗi chờ xác minh và báo lỗi chờ xử lý nội bộ.',
  icon: Inbox, kind: 'issue', path: reports + '?displayStatus=ACTION_REQUIRED&',
};
const replies: Queue = { label: 'Cần bổ sung thông tin', hint: 'Xem các mục nhà cung cấp đã hỏi và cập nhật nếu cần.', icon: FileText, kind: 'request', path: '/service-requests?status=AWAITING_INFO&' };
const receipts: Queue = { label: 'Thiết bị chờ nhận', hint: 'Máy chưa xác nhận bàn giao. Kiểm tra số sê-ri và vị trí trước khi nhận.', icon: PackageCheck, kind: 'receipt', path: '/equipment?pendingReceipt=true&' };
const sent: Queue = {
  label: 'Yêu cầu đã gửi', hint: 'Theo dõi tiến độ và phản hồi của nhà cung cấp.',
  icon: ClipboardList, kind: 'request', path: '/service-requests?',
};
const upcoming: Queue = {
  label: 'Bảo trì sắp đến hạn', hint: 'Kế hoạch trong 7 ngày tính từ hôm nay, gần nhất trước.',
  icon: ClipboardCheck, kind: 'plan', path: '/maintenance-plans?dueDays=7&',
};
const attention: Queue = {
  label: 'Bảo trì cần xử lý', hint: 'Kỳ đến hạn chưa xong, bảo trì thất bại hoặc có hạng mục không đạt.',
  icon: ClipboardList, kind: 'task', path: '/maintenance-tasks?',
};
const qr: Queue = {
  label: 'Báo lỗi QR', hint: 'Phản ánh từ người quét mã đang chờ xác minh. Các lượt báo cùng sự cố được gộp theo thiết bị.',
  icon: QrCode, kind: 'qr', path: '/public-qr-inquiries?status=NEW&',
};
const groups = [pending, replies, upcoming, attention, receipts, sent, qr];
function listPath(queue: Queue) {
  if (queue.kind === 'qr') return '/portal' + queue.path.replace(/&$/, '');
  if (queue.kind === 'plan' || queue.kind === 'task') {
    const site = new URLSearchParams(queue.path.split('?')[1]).get('siteId');
    return '/portal/maintenance' + (site ? '?siteId=' + encodeURIComponent(site) : '');
  }
  const path = { issue: 'issues', request: 'requests', receipt: 'equipment' }[queue.kind];
  const search = queue.path.split('?')[1].replace(/&$/, '');
  return '/portal/' + path + (search ? '?' + search : '');
}
const size = 5;
function useQueue(queue: Queue | undefined, page: number, revision: number) {
  return useDirectory<Page<Entry>>(queue?.kind === 'plan' || queue?.kind === 'task' ? 'maintenance' : queue?.kind === 'receipt' || queue?.kind === 'qr' ? 'assetM2' : 'requestsLive',
    queue ? queue.path + (queue.kind === 'task' && !queue.path.includes('attention=') ? 'attention=all&' : '') + 'page=' + page + '&pageSize=' + size : null, revision);
}

function RequestEquipment({ equipmentId, revision }: { equipmentId: string; revision: number }) {
  const { data: device, loading } = useWorkspaceData<EquipmentRecord>(
    'assetM2', equipmentId ? '/equipment/' + encodeURIComponent(equipmentId) : null, revision,
  );
  const site = useWorkspaceData<{ name: string }>(
    'organization', device?.customerSiteId && !device.siteDisplay?.name
      ? '/sites/' + encodeURIComponent(device.customerSiteId) : null, revision,
  );
  if (loading) return <small>Đang tải thiết bị…</small>;
  if (!device) return <small>Chưa tải được thông tin thiết bị</small>;
  const place = [
    device.siteDisplay?.name || site.data?.name,
    device.locationDisplay?.name || (device.locationId ? 'Chưa tải được vị trí' : 'Chưa ghi nhận vị trí'),
  ].filter(Boolean).join(' · ');
  return <>
    <small className="cd-device">{device.displayName || device.model?.name || 'Chưa có tên thiết bị'} · {device.assetCode}</small>
    <small>Vị trí lắp đặt: {place}</small>
  </>;
}

function record(item: Entry, siteId?: string) {
  if ('reportCount' in item) return {
    to: '/portal/public-qr-inquiries?id=' + encodeURIComponent(item.id),
    code: item.equipment.assetCode + ' · ' + new Date(item.createdAt).toLocaleString('vi-VN', {timeZone:'Asia/Ho_Chi_Minh'}),
    title: item.issueType || item.description,
    detail: [item.equipment.displayName, item.reportCount + ' lượt báo'].filter(Boolean).join(' · '),
    status: <StatusBadge status="NEW" label="Chờ xác minh"/>,
  };
  if ('nextDueDate' in item) return {
    to: '/portal/maintenance/' + item.id + '?kind=plan', code: 'Đến hạn ' + item.nextDueDate.split('-').reverse().join('/'),
    title: item.name, detail: '', status: <StatusBadge status="ACTIVE" label="Sắp đến hạn"/>,
  };
  if ('scheduledDate' in item) {
    const failed = item.completionSummary?.checklist?.filter(check => check.status === 'FAILED') ?? [];
    const overdue = Date.now() >= Date.parse(item.scheduledDate + 'T00:00:00+07:00') + 86400000;
    const issue = item.status === 'FAILED' || item.status === 'COMPLETED';
    const label = item.status === 'FAILED' ? 'Không thành công' : issue ? 'Có mục không đạt' : overdue ? 'Quá hạn' : 'Đến hạn hôm nay';
    return {
      to: '/portal/maintenance/' + item.id + '?kind=task', code: 'Kỳ ' + item.scheduledDate.split('-').reverse().join('/'),
      title: item.instructionTitle || 'Bảo trì định kỳ', detail: failed.map(check => check.title).join(' · '),
      status: <StatusBadge status={issue ? 'FAILED' : overdue ? 'OVERDUE' : 'PENDING'} label={label}/>,
    };
  }
  if ('assetCode' in item) return {
    to: '/portal/equipment?pendingReceipt=true&q=' + encodeURIComponent(item.assetCode) + (siteId ? '&siteId=' + siteId : ''), code: item.assetCode,
    title: item.displayName || item.model?.name || item.assetCode,
    detail: [item.serialNumber, item.siteDisplay?.name, item.locationDisplay?.name].filter(Boolean).join(' · '),
    status: <StatusBadge status="PENDING_RECEIPT" label="Chờ nhận"/>,
  };
  const date = new Date(item.createdAt).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  if ('reportCode' in item) {
    const status = item.awaitingConfirmation ? 'AWAITING_CONFIRMATION' : item.displayStatus;
    return {
      to: '/portal/issues?id=' + item.id, code: item.reportCode, title: item.title,
      detail: [item.equipmentName, item.siteName, date].filter(Boolean).join(' · '),
      status: <StatusBadge status={status} label={states[status]}/>,
    };
  }
  return { to: '/portal/requests/' + item.id, code: item.requestNo, title: item.title, detail: [requestTypes[item.type] ?? item.type, date].join(' · '),
    status: <StatusBadge status={item.status}/> };
}

export default function CustomerDashboard({ role, siteId }: { role: string; siteId?: string }) {
  const location = useLocation();
  const issueState = (path: string) => path.startsWith('/portal/issues') ? { issueBackground: location } : undefined;
  const overview = role === 'CUSTOMER_ADMIN' && !!siteId;
  const admin = role === 'CUSTOMER_ADMIN' && !overview;
  const manager = role === 'CUSTOMER_SITE_MANAGER' || overview;
  const query = overview ? '?siteId=' + encodeURIComponent(siteId) : '';
  const [attentionFilter, setAttentionFilter] = useState("all");
  const sentIndex = groups.indexOf(sent);
  const queues = overview ? groups.map(q => ({ ...q, path: q.path + query.slice(1) + '&' })) : groups;
  const [index, choose] = useState(0);
  const [page, go] = useState(1);
  const [requestStatus, setRequestStatus] = useState('');
  const active = queues[index];
  const filtered = active.kind === 'task' && attentionFilter !== 'all'
    ? { ...active, path: active.path + 'attention=' + attentionFilter + '&' }
    : index === sentIndex && requestStatus
    ? { ...active, path: active.path + 'status=' + encodeURIComponent(requestStatus) + '&' }
    : undefined;
  const queuePage = filtered ? 1 : page;
  const [revision, reload] = useState(0);
  useEffect(() => {
    const update = () => reload(n => n + 1);
    window.addEventListener('issues-changed', update);
    return () => window.removeEventListener('issues-changed', update);
  }, []);
  const [qrRevision, refreshQr] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshQr(n => n + 1);
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);
  const qrIndex = groups.indexOf(qr);
  const results = [
    useQueue(queues[0], index === 0 ? queuePage : 1, revision),
    useQueue(queues[1], index === 1 ? queuePage : 1, revision),
    useQueue(queues[2], index === 2 ? queuePage : 1, revision),
    useQueue(queues[3], index === 3 ? queuePage : 1, revision),
    useQueue(queues[4], index === 4 ? queuePage : 1, revision),
    useQueue(queues[5], index === 5 ? queuePage : 1, revision),
    useQueue(queues[qrIndex], index === qrIndex ? queuePage : 1, revision + qrRevision),
  ];
  // Keep the card total independent of the status selected in the list.
  const filteredResult = useQueue(filtered, page, revision);
  const { value, loading, error } = filtered ? filteredResult : results[index];
  const pages = Math.max(1, Math.ceil((value?.total ?? 0) / size));
  const site = overview ? '/portal/locations/' + siteId : '/portal/site-info';
  const devices = admin ? '/portal/equipment' : site + '#section=equipment';
  const links: [LucideIcon, string, string][] = [
    [Boxes, admin ? 'Thiết bị và nhận máy' : 'Địa điểm & thiết bị', devices],
    [ClipboardList, admin ? 'Báo lỗi nội bộ' : 'Báo lỗi chi nhánh', '/portal/issues' + query],
  ];
  if (admin || manager) links.push(
    [ClipboardCheck, 'Lịch bảo trì', '/portal/maintenance' + query],
  );
  links.push([Bell, 'Thông báo', '/portal/notifications']);
  const refresh = () => { go(1); reload(n => n + 1); };
  const request = useSupportRequest(() => {
    setRequestStatus('');
    if (sentIndex >= 0) choose(sentIndex);
    refresh();
  });
  return <section className="customer-desk">
    <header>
      <div>
        <PageTitle title="Bàn làm việc" />
        <p>{admin ? 'Quản trị khách hàng · Toàn doanh nghiệp' : manager ? 'Quản lý chi nhánh · Xác minh và theo dõi báo lỗi' : 'Theo dõi các sự cố bạn đã báo tại chi nhánh'}</p>
      </div>
      <div className="cd-actions">
        <button type="button" onClick={refresh} className="ws-button ws-button--secondary"><RefreshCw size={16}/> Làm mới</button>
        {admin || manager ? <button type="button" className="ws-button ws-button--primary" aria-haspopup="dialog" onClick={() => request.open()}><Plus size={17}/> Tạo yêu cầu hỗ trợ</button>
          : <Link className="ws-button ws-button--primary" to={devices}><Boxes size={17}/> Xem thiết bị</Link>}
      </div>
    </header>
    {(admin || manager) && request.content}
    <div className="cd-queues cd-queues--admin" role="group" aria-label="Chọn nhóm công việc">
      {queues.slice(0, qrIndex).map(({ label, icon: Icon }, i) =>
        <button type="button" key={label} title={queues[i].hint} aria-pressed={index === i} aria-controls="cd-list"
          onClick={() => { choose(i); go(1); }}>
          <Icon size={19}/><span>{label}</span>
          <strong>{results[i].error ? 'Lỗi tải' : results[i].value?.total ?? '…'}</strong>
        </button>)}
    </div>
    <button type="button" className="cd-qr" aria-controls="cd-list" aria-pressed={index === qrIndex}
      onClick={() => { choose(qrIndex); go(1); }}>
      <QrCode size={23}/><span><strong>Báo lỗi QR</strong><small>Phản ánh chờ xác minh từ người quét mã thiết bị</small></span>
      <b>{results[qrIndex].error ? 'Lỗi tải' : results[qrIndex].value?.total ?? '…'}</b><ChevronRight size={18}/>
    </button>
    <div className="cd-body">
      <section id="cd-list" aria-busy={loading} className="cd-panel">
        <header className="cd-list-header">
          <div><h2>{active.label}</h2><p>{active.hint}</p></div>
          {active.kind === 'task' && <select className="cd-request-status" aria-label="Lọc kỳ bảo trì"
            value={attentionFilter} onChange={event => { setAttentionFilter(event.target.value); go(1); }}>
            <option value="all">Tất cả kỳ cần xử lý</option>
            <option value="due">Đến hạn chưa hoàn tất</option>
            <option value="issues">Thất bại hoặc không đạt</option>
          </select>}
          {index === sentIndex && (
            <select className="cd-request-status" aria-label="Trạng thái yêu cầu" value={requestStatus}
              onChange={event => { setRequestStatus(event.target.value); go(1); }}>
              <option value="">Tất cả trạng thái</option>
              {requestStatuses.map(status => <option key={status} value={status}>{requestStatusLabels[status]}</option>)}
            </select>
          )}
          <Link to={listPath(filtered ?? active)} aria-label={'Xem tất cả · ' + active.label}>{active.kind === 'task' || active.kind === 'plan' ? 'Lịch bảo trì' : 'Xem tất cả'} <ArrowRight size={15}/></Link>
        </header>
        {loading && <p role="status">Đang tải danh sách…</p>}
        {error && <p role="alert">Không tải được danh sách. <button onClick={refresh}>Thử lại</button></p>}
        {value && !value.items.length && <div className="cd-empty"><Inbox size={32}/>
          <p>{page > 1 ? 'Trang này không còn dữ liệu.' : active.kind === 'task' ? 'Không có kỳ bảo trì nào cần xử lý trong nhóm này.' : active.kind === 'plan' ? 'Không có kế hoạch đến hạn trong 7 ngày.' : filtered ? 'Không có yêu cầu nào ở trạng thái này.' : active.kind === 'qr' ? 'Không có báo lỗi QR chờ xác minh.' : 'Chưa có hồ sơ trong nhóm này.'}</p>
          {page > 1 && <button onClick={() => go(1)}>Về trang đầu</button>}
        </div>}
        {value?.items.map(item => {
          const row = record(item, siteId);
          return <Link className="cd-row" key={item.id} to={row.to} state={issueState(row.to)}>
            <div>
              <small>{row.code}{'requestNo' in item && ' · ' + row.detail}</small>
              <strong>{row.title}</strong>
              {'scheduledDate' in item && row.detail && <small>Không đạt · {row.detail}</small>}
              {'requestNo' in item || 'scheduledDate' in item || 'nextDueDate' in item
                ? <RequestEquipment equipmentId={item.equipmentId} revision={revision}/>
                : <small>{row.detail}</small>}
            </div>
            {row.status}<ChevronRight size={17}/>
          </Link>;
        })}
        {value && pages > 1 && <footer>
          <button disabled={page <= 1} onClick={() => go(page - 1)}>Trước</button>
          Trang {page} / {pages}
          <button disabled={page >= pages} onClick={() => go(page + 1)}>Sau</button>
        </footer>}
      </section>
      <aside className="cd-panel">
        <h2>Truy cập nhanh</h2>
        {links.map(([Icon, label, path]) => <Link key={path} to={path} state={issueState(path)}><Icon size={17}/>{label}<ArrowRight size={15}/></Link>)}
        <div className="cd-guide"><QrCode size={26}/><strong>Báo lỗi bằng mã QR</strong>
          <p>Ai phát hiện sự cố cũng có thể quét mã QR trên thiết bị để gửi thông tin. Không cần tạo tài khoản trước.</p></div>
      </aside>
    </div>
  </section>;
}
